import "server-only";
import type { Bid, BidStatus, Collection } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { AppError, conflict, forbidden, notFound } from "@/lib/http";
import { assertVerified, type Actor } from "@/lib/auth/actor";
import { formatMoney, toMinor, type Currency } from "@/lib/money";
import { verifyOtp } from "@/modules/identity/service";
import { assertCanFinance, keyFactsFor } from "@/modules/credit/service";
import { getDriverById } from "@/modules/fleet/service";
import { closeTabby, collectionKeys, recordDirectPayment, startTabbyCheckout } from "@/modules/payments/collections";
import { recordTripEvent } from "@/modules/trips/service";
import { notify } from "@/modules/notifications/service";
import { assertDriverCanTake, assignDriver, runAfterCommit } from "./assign";
import { awardRequirement, canMoveBid, LIVE_BID_STATUSES } from "./bidMachine";
import { awardSchema, bidSchema } from "./schemas";

async function moveBid(tx: Db, bid: Bid, to: BidStatus, actorUserId: string | null): Promise<boolean> {
  if (!canMoveBid(bid.status, to)) return false;
  const res = await tx.bid.updateMany({ where: { id: bid.id, status: bid.status }, data: { status: to } });
  if (res.count === 0) return false;
  await writeAudit(tx, { actorUserId, action: `BID_${to}`, entityType: "Bid", entityId: bid.id, before: { status: bid.status }, after: { status: to } });
  return true;
}

/** Driver places a bid (or changes the price of their live bid). Any price: above or below the posted price. */
export async function placeBid(actor: Actor, loadId: string, raw: unknown): Promise<Bid> {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  assertVerified(actor);
  const input = bidSchema.parse(raw);
  const driver = await getDriverById(actor.driverId);
  if (!driver) throw notFound("Driver profile not found");

  return db.$transaction(async (tx) => {
    const load = await tx.load.findUnique({ where: { id: loadId }, include: { trip: true } });
    if (!load?.trip) throw notFound("Load not found");
    if (load.trip.status !== "POSTED") throw new AppError(409, "Bidding has closed for this load.", "BIDDING_CLOSED");
    assertDriverCanTake(driver, load);
    const amountMinor = toMinor(input.amount, load.currency as Currency);
    const note = input.note || null;
    const live = await tx.bid.findFirst({ where: { loadId, driverId: driver.id, status: { in: LIVE_BID_STATUSES } } });
    if (live?.status === "AWARD_PENDING_PAYMENT") throw conflict("The agency is confirming payment for your bid. You can't change it right now.");
    let bid: Bid;
    if (live) {
      bid = await tx.bid.update({ where: { id: live.id }, data: { amountMinor, note } });
    } else {
      // ON CONFLICT DO NOTHING on the partial unique index (one live bid per driver per load).
      await tx.bid.createMany({ data: [{ loadId, driverId: driver.id, amountMinor, currency: load.currency, note }], skipDuplicates: true });
      bid = await tx.bid.findFirstOrThrow({ where: { loadId, driverId: driver.id, status: { in: LIVE_BID_STATUSES } } });
    }
    await writeAudit(tx, { actorUserId: actor.userId, action: live ? "BID_UPDATED" : "BID_PLACED", entityType: "Bid", entityId: bid.id, before: live ?? undefined, after: bid });
    const vs = amountMinor === load.priceMinor ? "at the posted price" : amountMinor > load.priceMinor ? `${formatMoney(amountMinor - load.priceMinor, load.currency)} above the posted price` : `${formatMoney(load.priceMinor - amountMinor, load.currency)} below the posted price`;
    await recordTripEvent(tx, { tripId: load.trip.id, type: live ? "BID_UPDATED" : "BID_PLACED", note: `${driver.name} bid ${formatMoney(amountMinor, load.currency)} (${vs})`, actorUserId: actor.userId });
    notify({ orgId: load.agencyOrgId }, live ? "Bid updated" : "New bid", `${driver.name}: ${formatMoney(amountMinor, load.currency)}`);
    return bid;
  });
}

export async function withdrawBid(actor: Actor, bidId: string): Promise<void> {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  await db.$transaction(async (tx) => {
    const bid = await tx.bid.findUnique({ where: { id: bidId }, include: { load: { include: { trip: true } } } });
    if (!bid || bid.driverId !== actor.driverId) throw notFound("Bid not found");
    if (bid.status === "WITHDRAWN") return;
    if (bid.status !== "ACTIVE") throw conflict("This bid can no longer be withdrawn.");
    await moveBid(tx, bid, "WITHDRAWN", actor.userId);
    if (bid.load.trip) await recordTripEvent(tx, { tripId: bid.load.trip.id, type: "BID_WITHDRAWN", note: "A driver withdrew their bid", actorUserId: actor.userId });
  });
}

/** Bids on a load, cheapest first, with what the agency needs to choose. */
export async function listBidsForLoad(actor: Actor, loadId: string) {
  const load = await db.load.findUnique({ where: { id: loadId } });
  if (!load) throw notFound("Load not found");
  if (actor.role === "AGENCY" ? load.agencyOrgId !== actor.orgId : actor.role !== "ADMIN") throw forbidden();
  const bids = await db.bid.findMany({
    where: { loadId },
    orderBy: [{ amountMinor: "asc" }, { createdAt: "asc" }],
    include: { driver: { select: { id: true, name: true, companyName: true, vehicleType: true, vehicleNumber: true, _count: { select: { trips: { where: { status: "CLOSED" } } } } } } },
  });
  return bids.map((b) => ({ ...b, completedTrips: b.driver._count.trips }));
}

export async function myBids(actor: Actor) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  return db.bid.findMany({
    where: { driverId: actor.driverId },
    orderBy: { updatedAt: "desc" },
    take: 30,
    include: { load: { include: { agency: { select: { name: true } }, trip: { select: { id: true, status: true, driverId: true } } } } },
  });
}

export type AwardResult =
  | { status: "AWARDED"; tripId: string }
  | { status: "NEEDS_KEY_FACTS"; keyFacts: ReturnType<typeof keyFactsFor>; currency: string }
  | { status: "NEEDS_TOP_UP"; topUpMinor: number; currency: string }
  | { status: "NEEDS_EMAIL" }
  | { status: "REDIRECT"; url: string }
  | { status: "TABBY_REJECTED"; message: string };

/** Agency awards a bid. Above the posted price the payment is re-confirmed first (OTP / top-up / new Tabby checkout). */
export async function awardBid(actor: Actor, loadId: string, bidId: string, raw: unknown): Promise<AwardResult> {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  assertVerified(actor);
  const input = awardSchema.parse(raw ?? {});
  const load = await db.load.findUnique({ where: { id: loadId }, include: { trip: true, agency: true } });
  if (!load?.trip || load.agencyOrgId !== actor.orgId) throw notFound("Load not found");
  const bid = await db.bid.findUnique({ where: { id: bidId }, include: { driver: true } });
  if (!bid || bid.loadId !== loadId) throw notFound("Bid not found");
  if (load.trip.status !== "POSTED") throw conflict("This load already has a driver.");
  if (!LIVE_BID_STATUSES.includes(bid.status)) throw conflict("This bid is no longer open.");
  assertDriverCanTake(bid.driver, load);

  const need = awardRequirement(load.paymentMethod, bid.amountMinor, load.priceMinor);
  const extra = bid.amountMinor - load.priceMinor;

  if (need === "KEY_FACTS_OTP") {
    const expectedDelivery = new Date(load.pickupWindowStart.getTime() + load.durationSeconds * 1000);
    if (!input.otp) return { status: "NEEDS_KEY_FACTS", keyFacts: keyFactsFor(bid.amountMinor, load.tenorDays!, expectedDelivery), currency: load.currency };
    // The posted price is already reserved on the credit line; only the extra needs new headroom.
    await assertCanFinance(load.agencyOrgId, extra, load.tenorDays!, load.currency);
    await verifyOtp(actor.phone, "KEY_FACTS", input.otp);
  }
  if (need === "TOP_UP" && !input.confirmTopUp) return { status: "NEEDS_TOP_UP", topUpMinor: extra, currency: load.currency };

  if (need === "TABBY_CHECKOUT") {
    const user = await db.user.findUniqueOrThrow({ where: { id: actor.userId } });
    const email = input.buyerEmail ?? user.email;
    if (!email) return { status: "NEEDS_EMAIL" };
    if (input.buyerEmail && input.buyerEmail !== user.email) await db.user.update({ where: { id: user.id }, data: { email: input.buyerEmail } });
    await db.$transaction(async (tx) => {
      const fresh = await tx.bid.findUniqueOrThrow({ where: { id: bid.id } });
      if (fresh.status === "ACTIVE" && !(await moveBid(tx, fresh, "AWARD_PENDING_PAYMENT", actor.userId))) throw conflict("This bid just changed. Refresh and try again.");
      await recordTripEvent(tx, { tripId: load.trip!.id, type: "BID_AWARD_PENDING", note: `Awarding ${bid.driver.name}'s bid of ${formatMoney(bid.amountMinor, load.currency)}: waiting for a new Tabby payment`, actorUserId: actor.userId });
    });
    const res = await startTabbyCheckout({
      load,
      purpose: "AWARD",
      bidId: bid.id,
      amountMinor: bid.amountMinor,
      buyer: { name: user.name, email, phone: user.phone },
      lang: user.language === "ar" ? "ar" : "en",
      registeredSince: load.agency.createdAt,
      actorUserId: actor.userId,
    });
    if (!res.url) {
      await db.$transaction((tx) => revertTabbyAward(tx, bid.id));
      return { status: "TABBY_REJECTED", message: res.rejection ?? "Tabby is not available." };
    }
    return { status: "REDIRECT", url: res.url };
  }

  const { trip, afterCommit } = await db.$transaction(async (tx) => {
    const fresh = await tx.bid.findUniqueOrThrow({ where: { id: bid.id } });
    const trip = await tx.trip.findUniqueOrThrow({ where: { id: load.trip!.id } });
    if (need === "TOP_UP") {
      await recordDirectPayment(tx, { load, amountMinor: extra, purpose: "AWARD", bidId: bid.id, key: collectionKeys.topUp(bid.id), actorUserId: actor.userId });
      await recordTripEvent(tx, { tripId: trip.id, type: "TOP_UP_PAID", note: `Agency paid Rihla an extra ${formatMoney(extra, load.currency)} for the higher bid`, actorUserId: actor.userId });
    }
    if (!(await moveBid(tx, fresh, "AWARDED", actor.userId))) throw conflict("This bid just changed. Refresh and try again.");
    return assignDriver(tx, { load, trip, driver: bid.driver, priceMinor: bid.amountMinor, actorUserId: actor.userId, via: "BID", bidId: bid.id });
  });
  await runAfterCommit(afterCommit);
  return { status: "AWARDED", tripId: trip.id };
}

/** Tabby authorized the payment for an above-price award: give the load to that driver (inside the sync transaction). */
export async function completeTabbyAward(tx: Db, c: Collection): Promise<Array<() => Promise<void>>> {
  const bid = c.bidId ? await tx.bid.findUnique({ where: { id: c.bidId }, include: { driver: true } }) : null;
  const load = await tx.load.findUnique({ where: { id: c.loadId }, include: { trip: true } });
  if (!bid || !load?.trip) return [];
  if (bid.status !== "AWARD_PENDING_PAYMENT" || load.trip.status !== "POSTED") {
    // Someone else took the load meanwhile: release this new authorization.
    return [() => closeTabby(c.id, "The load was already assigned")];
  }
  await moveBid(tx, bid, "AWARDED", load.createdById);
  const { afterCommit } = await assignDriver(tx, { load, trip: load.trip, driver: bid.driver, priceMinor: bid.amountMinor, actorUserId: load.createdById, via: "BID", bidId: bid.id, tabbyCollectionId: c.id });
  return afterCommit;
}

/** The above-price Tabby checkout was declined or abandoned: the bid is open again. */
export async function revertTabbyAward(tx: Db, bidId: string): Promise<void> {
  const bid = await tx.bid.findUnique({ where: { id: bidId } });
  if (bid?.status === "AWARD_PENDING_PAYMENT") await moveBid(tx, bid, "ACTIVE", null);
}

/** Close the other live bids on a load (driver assigned, or load cancelled). */
export async function closeBidsForLoad(tx: Db, loadId: string, exceptBidId: string | null, reason: string): Promise<void> {
  const live = await tx.bid.findMany({ where: { loadId, status: { in: LIVE_BID_STATUSES }, ...(exceptBidId ? { id: { not: exceptBidId } } : {}) } });
  for (const b of live) {
    if (await moveBid(tx, b, "LOST", null)) notify({ driverId: b.driverId }, "Bid closed", reason);
  }
}
