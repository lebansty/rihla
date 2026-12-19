import "server-only";
import { randomInt } from "crypto";
import type { Prisma, TruckType } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { AppError, badRequest, forbidden, notFound } from "@/lib/http";
import { assertVerified, type Actor } from "@/lib/auth/actor";
import { COUNTRY_CURRENCY, toMinor, type Currency } from "@/lib/money";
import { getRoute } from "@/lib/geo/services";
import { verifyOtp } from "@/modules/identity/service";
import { assertCanFinance, createDrawdown, dispatchDrawdown, getCreditSummary, keyFactsFor } from "@/modules/credit/service";
import { getDriverById } from "@/modules/fleet/service";
import { hasActiveTrip, recordTripEvent, transitionTrip } from "@/modules/trips/service";
import { notify } from "@/modules/notifications/service";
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

export async function postLoad(actor: Actor, raw: unknown) {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  assertVerified(actor);
  const input = postLoadSchema.parse(raw);
  const org = await db.organization.findUniqueOrThrow({ where: { id: actor.orgId } });
  const currency: Currency = COUNTRY_CURRENCY[org.countryCode] ?? config().DEFAULT_CURRENCY;
  const priceMinor = toMinor(input.price, currency);

  if (input.paymentMethod === "PAY_LATER") {
    await assertCanFinance(org.id, priceMinor, input.tenorDays!, currency);
    if (!input.keyFactsOtp) throw new AppError(400, "Accept the key facts with the OTP sent to your phone.", "KEY_FACTS_REQUIRED");
    await verifyOtp(actor.phone, "KEY_FACTS", input.keyFactsOtp);
  }

  const route = await getRoute([input.pickup.lat, input.pickup.lng], [input.drop.lat, input.drop.lng]);

  const created = await db.$transaction(async (tx) => {
    if (input.paymentMethod === "PAY_LATER") await assertCanFinance(org.id, priceMinor, input.tenorDays!, currency, tx);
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
        truckType: input.truckType,
        priceMinor,
        currency,
        paymentMethod: input.paymentMethod,
        tenorDays: input.paymentMethod === "PAY_LATER" ? input.tenorDays : null,
        keyFactsAcceptedAt: input.paymentMethod === "PAY_LATER" ? new Date() : null,
        distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds,
        routeGeometry: route.geometry as unknown as Prisma.InputJsonValue,
        countryCode: org.countryCode,
      },
    });
    const trip = await tx.trip.create({
      data: { loadId: load.id, pickupOtp: otp4(), deliveryOtp: otp4(), countryCode: org.countryCode },
    });
    await recordTripEvent(tx, {
      tripId: trip.id,
      type: "STATUS",
      to: "POSTED",
      note: input.paymentMethod === "PAY_LATER" ? `Load posted with Rihla Pay Later (${input.tenorDays} days); key facts accepted by OTP` : "Load posted (pay directly, outside Rihla)",
      actorUserId: actor.userId,
    });
    await writeAudit(tx, { actorUserId: actor.userId, action: "LOAD_POSTED", entityType: "Load", entityId: load.id, after: load });
    return { load, trip };
  });
  return created;
}

export async function listOpenLoads(actor: Actor, opts: { all?: boolean } = {}) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  const driver = await getDriverById(actor.driverId);
  const where: Prisma.LoadWhereInput = { trip: { status: "POSTED", driverId: null } };
  if (!opts.all && driver?.truckType) where.truckType = driver.truckType as TruckType;
  return db.load.findMany({ where, orderBy: { pickupWindowStart: "asc" }, include: { agency: { select: { name: true } }, trip: { select: { id: true } } }, take: 100 });
}

export async function acceptLoad(actor: Actor, loadId: string) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  assertVerified(actor);
  const driver = await getDriverById(actor.driverId);
  if (!driver) throw notFound("Driver profile not found");
  if (!driver.truckType) throw badRequest("Add your truck type in your profile before accepting loads.");
  if (!driver.available) throw badRequest("Turn on 'Available for loads' first.");

  let drawdownId: string | null = null;
  const trip = await db.$transaction(async (tx) => {
    const load = await tx.load.findUnique({ where: { id: loadId }, include: { trip: true } });
    if (!load || !load.trip) throw notFound("Load not found");
    if (load.trip.status !== "POSTED") throw new AppError(409, "Sorry, this load was just taken by another driver.", "TAKEN");
    if (await hasActiveTrip(tx, driver.id)) throw badRequest("Finish your current trip before accepting another load.");
    const t = await transitionTrip(tx, load.trip, "ACCEPTED", actor.userId, {
      note: `Accepted by ${driver.name} (${driver.rcNumber})`,
      patch: { driverId: driver.id },
    });
    if (load.paymentMethod === "PAY_LATER" && load.tenorDays) {
      const dd = await createDrawdown(tx, {
        tripId: t.id,
        orgId: load.agencyOrgId,
        principalMinor: load.priceMinor,
        currency: load.currency,
        tenorDays: load.tenorDays,
        countryCode: load.countryCode,
        actorUserId: actor.userId,
      });
      drawdownId = dd.id;
      await recordTripEvent(tx, { tripId: t.id, type: "FINANCE_REQUESTED", note: "Loan request sent to Demo Finance Partner", actorUserId: actor.userId });
    }
    notify({ orgId: load.agencyOrgId }, "Driver assigned", `${driver.name} accepted your load`);
    return t;
  });
  if (drawdownId) await dispatchDrawdown(drawdownId).catch((e) => console.error("[marketplace] drawdown dispatch failed; worker will retry", e));
  return trip;
}
