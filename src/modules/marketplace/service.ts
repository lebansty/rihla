import "server-only";
import { randomInt } from "crypto";
import type { Prisma, VehicleType } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { AppError, badRequest, forbidden, notFound } from "@/lib/http";
import { assertVerified, type Actor } from "@/lib/auth/actor";
import { COUNTRY_CURRENCY, formatMoney, toMinor, type Currency } from "@/lib/money";
import { getRoute } from "@/lib/geo/services";
import { verifyOtp } from "@/modules/identity/service";
import { assertCanFinance, getCreditSummary, keyFactsFor } from "@/modules/credit/service";
import { getDriverById } from "@/modules/fleet/service";
import { capacityFor, loadTypesFor } from "@/modules/fleet/vehicleTypes";
import { collectionKeys, recordDirectPayment, startTabbyCheckout, type TabbyCheckoutResult } from "@/modules/payments/collections";
import { tabbyCurrencyOk, tabbyEnabled } from "@/modules/payments/tabby";
import { recordTripEvent } from "@/modules/trips/service";
import { assertDriverCanTake, assignDriver, runAfterCommit } from "./assign";
import { postLoadSchema } from "./schemas";

function otp4(): string {
  return String(randomInt(1000, 9999));
}

/** Sum of Pay Later loads not yet assigned to a driver (reserved against the credit line). */
export async function pendingPayLaterMinor(orgId: string, tx: Db = db): Promise<number> {
  const r = await tx.load.aggregate({
    where: { agencyOrgId: orgId, paymentMethod: "PAY_LATER", trip: { status: "POSTED" } },
    _sum: { priceMinor: true },
  });
  return r._sum.priceMinor ?? 0;
}

export async function previewKeyFacts(actor: Actor, price: number, tenorDays: number, pickupDate: Date, durationSeconds: number) {
  if (!actor.orgId) throw forbidden();
  const summary = await getCreditSummary(actor.orgId);
  if (!summary) throw badRequest("Rihla Pay Later is not enabled for your company yet.");
  const currency = summary.currency as Currency;
  const expectedDelivery = new Date(pickupDate.getTime() + durationSeconds * 1000);
  return { currency, ...keyFactsFor(toMinor(price, currency), tenorDays, expectedDelivery) };
}

/** Which payment methods the agency can use for a new load. */
export async function paymentOptions(actor: Actor): Promise<{ currency: string; tabby: boolean; email: string | null }> {
  if (!actor.orgId) throw forbidden();
  const org = await db.organization.findUniqueOrThrow({ where: { id: actor.orgId } });
  const currency = COUNTRY_CURRENCY[org.countryCode] ?? config().DEFAULT_CURRENCY;
  const user = await db.user.findUnique({ where: { id: actor.userId }, select: { email: true } });
  return { currency, tabby: tabbyEnabled() && tabbyCurrencyOk(currency), email: user?.email ?? null };
}

export async function postLoad(actor: Actor, raw: unknown): Promise<{ loadId: string; tripId: string; redirect: string | null; tabbyRejection: string | null }> {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  assertVerified(actor);
  const input = postLoadSchema.parse(raw);
  const org = await db.organization.findUniqueOrThrow({ where: { id: actor.orgId } });
  const currency: Currency = COUNTRY_CURRENCY[org.countryCode] ?? config().DEFAULT_CURRENCY;
  const priceMinor = toMinor(input.price, currency);
  const method = input.paymentMethod;

  if (method === "PAY_LATER") {
    await assertCanFinance(org.id, priceMinor, input.tenorDays!, currency);
    if (!input.keyFactsOtp) throw new AppError(400, "Accept the key facts with the OTP sent to your phone.", "KEY_FACTS_REQUIRED");
    await verifyOtp(actor.phone, "KEY_FACTS", input.keyFactsOtp);
  }
  if (method === "TABBY") {
    if (!tabbyEnabled()) throw badRequest("Tabby is not available right now.");
    if (!tabbyCurrencyOk(currency)) throw badRequest("Tabby works only for loads paid in AED or SAR.", "TABBY_CURRENCY");
    await db.user.update({ where: { id: actor.userId }, data: { email: input.buyerEmail } });
  }

  const route = await getRoute([input.pickup.lat, input.pickup.lng], [input.drop.lat, input.drop.lng]);
  const price = formatMoney(priceMinor, currency);

  const created = await db.$transaction(async (tx) => {
    if (method === "PAY_LATER") await assertCanFinance(org.id, priceMinor, input.tenorDays!, currency, tx);
    const load = await tx.load.create({
      data: {
        agencyOrgId: org.id,
        createdById: actor.userId,
        pickupAddress: input.pickup.address,
        pickupLat: input.pickup.lat,
        pickupLng: input.pickup.lng,
        dropAddress: input.drop.address,
        dropLat: input.drop.lat,
        dropLng: input.drop.lng,
        pickupWindowStart: input.pickupWindowStart,
        pickupWindowEnd: input.pickupWindowEnd,
        goodsType: input.goodsType,
        weightTonnes: input.weightTonnes,
        vehicleType: input.vehicleType as VehicleType,
        priceMinor,
        currency,
        paymentMethod: method,
        tenorDays: method === "PAY_LATER" ? input.tenorDays : null,
        keyFactsAcceptedAt: method === "PAY_LATER" ? new Date() : null,
        distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds,
        routeGeometry: route.geometry as unknown as Prisma.InputJsonValue,
        countryCode: org.countryCode,
      },
    });
    const status = method === "TABBY" ? "AWAITING_PAYMENT" : "POSTED";
    const trip = await tx.trip.create({
      data: { loadId: load.id, status, priceMinor, pickupOtp: otp4(), deliveryOtp: otp4(), countryCode: org.countryCode },
    });
    const note =
      method === "PAY_LATER"
        ? `Load posted with Rihla Pay Later (${input.tenorDays} days); key facts accepted by OTP`
        : method === "DIRECT"
          ? `Load posted; agency paid ${price} to Rihla (held until delivery)`
          : `Load created; waiting for the Tabby payment of ${price}`;
    await recordTripEvent(tx, { tripId: trip.id, type: "STATUS", to: status, note, actorUserId: actor.userId });
    if (method === "DIRECT") {
      await recordDirectPayment(tx, { load, amountMinor: priceMinor, purpose: "POSTING", key: collectionKeys.prepay(load.id), actorUserId: actor.userId });
    }
    await writeAudit(tx, { actorUserId: actor.userId, action: "LOAD_POSTED", entityType: "Load", entityId: load.id, after: load });
    return { load, trip };
  });

  if (method !== "TABBY") return { loadId: created.load.id, tripId: created.trip.id, redirect: null, tabbyRejection: null };
  const checkout = await checkoutLoadWithTabby(actor, created.load.id, input.buyerEmail!);
  return { loadId: created.load.id, tripId: created.trip.id, redirect: checkout.url, tabbyRejection: checkout.rejection };
}

/** Start (or restart, after a decline/cancel) the Tabby checkout for a load awaiting payment. */
export async function checkoutLoadWithTabby(actor: Actor, loadId: string, buyerEmail?: string): Promise<TabbyCheckoutResult> {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  const load = await db.load.findUnique({ where: { id: loadId }, include: { trip: true, agency: true } });
  if (!load || load.agencyOrgId !== actor.orgId) throw notFound("Load not found");
  if (load.paymentMethod !== "TABBY" || load.trip?.status !== "AWAITING_PAYMENT") throw badRequest("This load is not waiting for a Tabby payment.");
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.userId } });
  const email = buyerEmail ?? user.email;
  if (!email) throw badRequest("Tabby needs your email address.");
  if (buyerEmail && buyerEmail !== user.email) await db.user.update({ where: { id: user.id }, data: { email: buyerEmail } });
  return startTabbyCheckout({
    load,
    purpose: "POSTING",
    amountMinor: load.priceMinor,
    buyer: { name: user.name, email, phone: user.phone },
    lang: user.language === "ar" ? "ar" : "en",
    registeredSince: load.agency.createdAt,
    actorUserId: actor.userId,
  });
}

/** Open loads this driver's vehicle can carry: same kind of vehicle at the same or a smaller size, weight within capacity. */
export async function listOpenLoads(actor: Actor) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  const driver = await getDriverById(actor.driverId);
  if (!driver?.vehicleType) return [];
  const where: Prisma.LoadWhereInput = {
    trip: { status: "POSTED", driverId: null },
    countryCode: driver.countryCode,
    vehicleType: { in: loadTypesFor(driver.vehicleType) as VehicleType[] },
    weightTonnes: { lte: capacityFor(driver.vehicleType) ?? 0 },
  };
  return db.load.findMany({
    where,
    orderBy: { pickupWindowStart: "asc" },
    include: {
      agency: { select: { name: true } },
      trip: { select: { id: true } },
      bids: { where: { driverId: actor.driverId, status: { in: ["ACTIVE", "AWARD_PENDING_PAYMENT"] } }, select: { id: true, amountMinor: true, note: true, status: true } },
      _count: { select: { bids: { where: { status: "ACTIVE" } } } },
    },
    take: 100,
  });
}

/** Instant accept at the posted price. */
export async function acceptLoad(actor: Actor, loadId: string) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  assertVerified(actor);
  const driver = await getDriverById(actor.driverId);
  if (!driver) throw notFound("Driver profile not found");

  const { trip, afterCommit } = await db.$transaction(async (tx) => {
    const load = await tx.load.findUnique({ where: { id: loadId }, include: { trip: true } });
    if (!load || !load.trip) throw notFound("Load not found");
    if (load.trip.status !== "POSTED") throw new AppError(409, "Sorry, this load was just taken by another driver.", "TAKEN");
    assertDriverCanTake(driver, load);
    return assignDriver(tx, { load, trip: load.trip, driver, priceMinor: load.priceMinor, actorUserId: actor.userId, via: "ACCEPT" });
  });
  await runAfterCommit(afterCommit);
  return trip;
}
