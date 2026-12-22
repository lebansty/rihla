import "server-only";
import { z } from "zod";
import type { DocKind, PayoutInstruction, PayoutStage, Prisma, Trip, TripStatus } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { AppError, badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { formatMoney } from "@/lib/money";
import { countDocuments, listDocuments, markOwnerDocumentsVerified, saveDocument } from "@/modules/documents/service";
import { cancelDrawdownForTrip, getDrawdownForTrip, setDueDateOnDelivery } from "@/modules/credit/service";
import { createPayoutInstruction, dispatchPayout, payoutsForTrip } from "@/modules/payments/service";
import { collectionsForLoad, dispatchDisbursement, heldForLoad, refundLoadMoney, requestPartnerDisbursement, runTabbyAfterCommit } from "@/modules/payments/collections";
import { Accounts, postTransaction } from "@/modules/ledger/service";
import { notify } from "@/modules/notifications/service";
import { assertTripTransition, InvalidTransitionError, ACTIVE_TRIP_STATUSES } from "./stateMachine";

export async function getTripParties(tripId: string): Promise<{ agencyOrgId: string; driverId: string | null } | null> {
  const t = await db.trip.findUnique({ where: { id: tripId }, select: { driverId: true, load: { select: { agencyOrgId: true } } } });
  return t ? { agencyOrgId: t.load.agencyOrgId, driverId: t.driverId } : null;
}

export async function recordTripEvent(
  tx: Db,
  e: { tripId: string; type: string; note?: string; actorUserId: string | null; from?: TripStatus; to?: TripStatus; data?: Prisma.InputJsonValue },
): Promise<void> {
  await tx.tripEvent.create({
    data: { tripId: e.tripId, type: e.type, note: e.note, actorUserId: e.actorUserId, fromStatus: e.from, toStatus: e.to, data: e.data },
  });
}

const TIMESTAMP_FOR: Partial<Record<TripStatus, keyof Trip>> = {
  ACCEPTED: "acceptedAt",
  AT_PICKUP: "arrivedPickupAt",
  IN_TRANSIT: "startedAt",
  AT_DROP: "arrivedDropAt",
  DELIVERED: "deliveredAt",
  POD_VERIFIED: "podVerifiedAt",
  CLOSED: "closedAt",
  CANCELLED: "cancelledAt",
};

/** The single place a trip changes status: validates the transition, guards against races, writes TripEvent + AuditLog. */
export async function transitionTrip(
  tx: Db,
  trip: Trip,
  to: TripStatus,
  actorUserId: string | null,
  opts: { note?: string; patch?: Prisma.TripUncheckedUpdateManyInput; at?: Date } = {},
): Promise<Trip> {
  try {
    assertTripTransition(trip.status, to);
  } catch (e) {
    if (e instanceof InvalidTransitionError) throw new AppError(409, `This trip is ${trip.status.replace(/_/g, " ").toLowerCase()} and can't move to ${to.replace(/_/g, " ").toLowerCase()}.`, "INVALID_TRANSITION");
    throw e;
  }
  const at = opts.at ?? new Date();
  const tsField = TIMESTAMP_FOR[to];
  const res = await tx.trip.updateMany({
    where: { id: trip.id, status: trip.status },
    data: { status: to, ...(tsField ? { [tsField]: at } : {}), ...(opts.patch ?? {}) },
  });
  if (res.count === 0) throw new AppError(409, "This trip was just updated. Refresh and try again.", "STALE");
  const after = await tx.trip.findUniqueOrThrow({ where: { id: trip.id } });
  await recordTripEvent(tx, { tripId: trip.id, type: "STATUS", from: trip.status, to, note: opts.note, actorUserId });
  await writeAudit(tx, { actorUserId, action: `TRIP_${to}`, entityType: "Trip", entityId: trip.id, before: { status: trip.status }, after: { status: to, ...(opts.patch ?? {}) } });
  return after;
}

const tripInclude = {
  load: { include: { agency: { include: { clearingAgents: { orderBy: { createdAt: "asc" } } } } } },
  driver: { include: { user: { select: { phone: true } } } },
  events: { orderBy: { createdAt: "asc" } },
  drawdown: true,
  payouts: { orderBy: { createdAt: "asc" } },
  collections: { orderBy: { createdAt: "asc" } },
  reviews: true,
} satisfies Prisma.TripInclude;

export type TripDetail = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

function canSee(actor: Actor, t: { driverId: string | null; status: TripStatus; load: { agencyOrgId: string } }): boolean {
  if (actor.role === "ADMIN" || actor.role === "LENDER") return true;
  if (actor.role === "AGENCY") return t.load.agencyOrgId === actor.orgId;
  if (actor.role === "DRIVER") return t.driverId === actor.driverId || (t.status === "POSTED" && t.driverId === null);
  return false;
}

export async function getTripForActor(actor: Actor, tripId: string): Promise<TripDetail> {
  const t = await db.trip.findUnique({ where: { id: tripId }, include: tripInclude });
  if (!t) throw notFound("Trip not found");
  if (!canSee(actor, t)) throw forbidden();
  // Clearing agents' numbers are for the driver doing this trip, not for every driver looking at an open load.
  if (actor.role === "DRIVER" && t.driverId !== actor.driverId) t.load.agency.clearingAgents = [];
  return t;
}

export async function getTripByLoadForActor(actor: Actor, loadId: string): Promise<TripDetail> {
  const t = await db.trip.findUnique({ where: { loadId }, select: { id: true } });
  if (!t) throw notFound("Load not found");
  return getTripForActor(actor, t.id);
}

export async function tripDocuments(tripId: string) {
  return listDocuments("TRIP", tripId);
}

// ---------------------------------------------------------------- actions

export const tripActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ARRIVE_PICKUP") }),
  z.object({ action: z.literal("VERIFY_PICKUP"), otp: z.string().regex(/^\d{4,6}$/, "Enter the pickup code") }),
  z.object({ action: z.literal("START") }),
  z.object({ action: z.literal("ARRIVE_DROP") }),
  // otp is required only when the agency asked for delivery with a code (Load.deliveryOtpRequired).
  z.object({ action: z.literal("VERIFY_DELIVERY"), otp: z.string().regex(/^\d{4,6}$/, "Enter the delivery code").optional() }),
  z.object({ action: z.literal("CONFIRM_DELIVERY") }),
  z.object({ action: z.literal("DISPUTE"), reason: z.string().trim().min(5, "Describe the problem (at least 5 characters)").max(500) }),
  z.object({ action: z.literal("VERIFY_POD") }),
  z.object({ action: z.literal("RESOLVE_DISPUTE"), note: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("CANCEL"), reason: z.string().trim().min(3).max(300) }),
]);
export type TripAction = z.infer<typeof tripActionSchema>;

const ROLE_FOR_ACTION: Record<TripAction["action"], Actor["role"][]> = {
  ARRIVE_PICKUP: ["DRIVER"],
  VERIFY_PICKUP: ["DRIVER"],
  START: ["DRIVER"],
  ARRIVE_DROP: ["DRIVER"],
  VERIFY_DELIVERY: ["DRIVER"],
  CONFIRM_DELIVERY: ["AGENCY"],
  DISPUTE: ["AGENCY"],
  VERIFY_POD: ["ADMIN"],
  RESOLVE_DISPUTE: ["ADMIN"],
  CANCEL: ["AGENCY", "ADMIN"],
};

export async function performTripAction(actor: Actor, tripId: string, action: TripAction): Promise<Trip> {
  if (!ROLE_FOR_ACTION[action.action].includes(actor.role)) throw forbidden("Your role can't perform this step");
  const afterCommit: Array<() => Promise<void>> = [];

  const result = await db.$transaction(async (tx) => {
    const trip = await tx.trip.findUnique({ where: { id: tripId }, include: { load: true } });
    if (!trip) throw notFound("Trip not found");
    if (actor.role === "DRIVER" && trip.driverId !== actor.driverId) throw forbidden();
    if (actor.role === "AGENCY" && trip.load.agencyOrgId !== actor.orgId) throw forbidden();
    const uid = actor.userId;

    switch (action.action) {
      case "ARRIVE_PICKUP":
        return transitionTrip(tx, trip, "AT_PICKUP", uid, { note: "Driver arrived at pickup" });

      case "VERIFY_PICKUP": {
        if (trip.status !== "AT_PICKUP") throw badRequest("Mark 'Arrived at pickup' first.");
        if (trip.pickupVerifiedAt) return trip;
        if (action.otp !== trip.pickupOtp) throw badRequest("That pickup code is not correct. Ask the agency for the code shown in their app.", "OTP_INVALID");
        const dd = trip.load.paymentMethod === "PAY_LATER" ? await getDrawdownForTrip(trip.id, tx) : null;
        if (dd?.status === "REQUESTED") throw new AppError(409, "Finance approval is still processing. Try again in a few seconds.", "FINANCE_PENDING");
        if (trip.load.paymentMethod !== "PAY_LATER" && (await heldForLoad(tx, trip.loadId)) < trip.priceMinor) {
          throw new AppError(409, "The agency's payment to Rihla is still processing. Try again in a few seconds.", "PAYMENT_PENDING");
        }
        await tx.trip.update({ where: { id: trip.id }, data: { pickupVerifiedAt: new Date() } });
        await recordTripEvent(tx, { tripId: trip.id, type: "PICKUP_OTP_VERIFIED", note: "Pickup code verified, goods loaded", actorUserId: uid });
        return tx.trip.findUniqueOrThrow({ where: { id: trip.id } });
      }

      case "START": {
        if (!trip.pickupVerifiedAt) throw badRequest("Verify the pickup code before starting the trip.");
        if ((await countDocuments(tx, "TRIP", trip.id, "PICKUP_PHOTO")) === 0) throw badRequest("Take at least one photo of the loaded truck or invoice first.");
        return transitionTrip(tx, trip, "IN_TRANSIT", uid, { note: "Trip started, GPS sharing on" });
      }

      case "ARRIVE_DROP": {
        const { endSimulation } = await import("@/modules/tracking/service");
        await endSimulation(tx, trip.id);
        return transitionTrip(tx, trip, "AT_DROP", uid, { note: "Driver arrived at drop" });
      }

      case "VERIFY_DELIVERY": {
        if (trip.status !== "AT_DROP") throw badRequest("Mark 'Arrived at drop' first.");
        if ((await countDocuments(tx, "TRIP", trip.id, "POD")) === 0) throw badRequest("Upload a photo of the signed delivery note first.");
        const needsCode = trip.load.deliveryOtpRequired;
        if (needsCode && !action.otp) throw badRequest("Enter the delivery code from the receiver.", "OTP_REQUIRED");
        if (needsCode && action.otp !== trip.deliveryOtp) throw badRequest("That delivery code is not correct. Ask the receiver for the code.", "OTP_INVALID");
        const now = new Date();
        const t = await transitionTrip(tx, trip, "DELIVERED", uid, { note: needsCode ? "Delivery code verified, proof of delivery uploaded" : "Delivered with proof of delivery (no code needed for this load)", at: now });
        await setDueDateOnDelivery(tx, trip.id, now);
        notify({ orgId: trip.load.agencyOrgId }, "Delivered", "Your load was delivered. Please confirm delivery.");
        return t;
      }

      case "CONFIRM_DELIVERY":
      case "VERIFY_POD":
      case "RESOLVE_DISPUTE": {
        const note =
          action.action === "CONFIRM_DELIVERY" ? "Agency confirmed delivery" : action.action === "VERIFY_POD" ? "Rihla operations verified proof of delivery" : `Dispute resolved: ${action.note}`;
        if (action.action === "RESOLVE_DISPUTE" && trip.status !== "DISPUTED") throw badRequest("This trip has no open dispute.");
        const t = await transitionTrip(tx, trip, "POD_VERIFIED", uid, { note });
        await markOwnerDocumentsVerified(tx, "TRIP", trip.id);
        const next = await releaseDriverPayment(tx, { ...t, load: trip.load }, uid);
        if (next.payoutId) afterCommit.push(() => dispatchPayout(next.payoutId!));
        if (next.disbursementId) afterCommit.push(() => dispatchDisbursement(next.disbursementId!));
        return tx.trip.findUniqueOrThrow({ where: { id: trip.id } });
      }

      case "DISPUTE":
        return transitionTrip(tx, trip, "DISPUTED", uid, { note: `Dispute raised: ${action.reason}`, patch: { disputeReason: action.reason } });

      case "CANCEL": {
        if (trip.pickupVerifiedAt) throw badRequest("Goods are already loaded; this trip can't be cancelled. Raise a dispute with Rihla operations.");
        await cancelDrawdownForTrip(tx, trip.id, uid);
        const work = await refundLoadMoney(tx, { loadId: trip.loadId, amountMinor: "ALL", reason: "Load cancelled", actorUserId: uid });
        await tx.collection.updateMany({ where: { loadId: trip.loadId, status: "CREATED", source: "TABBY" }, data: { status: "CANCELLED", failureReason: "Load cancelled" } });
        afterCommit.push(() => runTabbyAfterCommit(work, "Load cancelled"));
        const { closeBidsForLoad } = await import("@/modules/marketplace/bids");
        await closeBidsForLoad(tx, trip.loadId, null, "Load cancelled");
        return transitionTrip(tx, trip, "CANCELLED", uid, { note: `Cancelled: ${action.reason}` });
      }
    }
  });

  for (const fn of afterCommit) await fn().catch((e) => console.error("[trips] after-commit step failed", e));
  return result;
}

/**
 * Delivery confirmed (agency, auto-confirm, admin POD check or dispute resolution). Money always reaches the driver
 * through Rihla, 100% in one payout, never before this point:
 *  - Pay Later: ask the finance partner to disburse the freight to Rihla; the payout follows when it arrives;
 *  - Direct / Tabby: the agency's money is already with Rihla, so the payout is created now.
 */
async function releaseDriverPayment(
  tx: Db,
  trip: Trip & { load: { id: string; priceMinor: number; currency: string; paymentMethod: string } },
  uid: string | null,
): Promise<{ payoutId?: string; disbursementId?: string }> {
  if (!trip.driverId) {
    await transitionTrip(tx, trip, "CLOSED", uid, { note: "Trip closed" });
    return {};
  }
  if (trip.load.paymentMethod === "PAY_LATER") {
    const dd = await getDrawdownForTrip(trip.id, tx);
    if (dd?.status !== "APPROVED") {
      await transitionTrip(tx, trip, "CLOSED", uid, { note: "Trip closed (no approved Pay Later loan; freight settled outside Rihla)" });
      return {};
    }
    const c = await requestPartnerDisbursement(tx, { tripId: trip.id, loadId: trip.loadId, amountMinor: dd.principalMinor, currency: dd.currency, countryCode: trip.countryCode, actorUserId: uid });
    await recordTripEvent(tx, { tripId: trip.id, type: "DISBURSEMENT_REQUESTED", note: `Demo Finance Partner asked to pay the freight (${formatMoney(dd.principalMinor, dd.currency)}) to Rihla; Rihla then pays the driver`, actorUserId: uid });
    return { disbursementId: c.id };
  }
  const collections = await collectionsForLoad(trip.loadId, tx);
  if (collections.length === 0) {
    // Trips created before Rihla collected payments.
    await transitionTrip(tx, trip, "CLOSED", uid, { note: "Trip closed (paid directly by the agency, outside Rihla)" });
    return {};
  }
  const held = await heldForLoad(tx, trip.loadId);
  if (held < trip.priceMinor) throw new AppError(409, "The agency's payment hasn't reached Rihla yet, so the driver can't be paid. Rihla operations will follow up.", "PAYMENT_PENDING");
  await postTransaction(tx, {
    refType: "Trip",
    refId: trip.id,
    currency: trip.load.currency,
    countryCode: trip.countryCode,
    memo: "Delivery confirmed: agency's payment now owed to the driver",
    lines: [
      { account: Accounts.agencyPrepayment(trip.loadId), debitMinor: trip.priceMinor },
      { account: Accounts.driverPayable(trip.id), creditMinor: trip.priceMinor },
    ],
  });
  return { payoutId: (await payDriverFromRihla(tx, trip.id, uid)) ?? undefined };
}

/** Create Rihla's single 100% payout to the driver (idempotent). Called once Rihla holds the freight. */
export async function payDriverFromRihla(tx: Db, tripId: string, uid: string | null): Promise<string | null> {
  const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId }, include: { load: true, drawdown: true } });
  if (!trip.driverId) return null;
  const { payout, created } = await createPayoutInstruction(tx, {
    tripId: trip.id,
    drawdownId: trip.drawdown?.id ?? null,
    driverId: trip.driverId,
    stage: "FULL",
    amountMinor: trip.priceMinor,
    currency: trip.load.currency,
    countryCode: trip.countryCode,
    actorUserId: uid,
  });
  if (created) await recordTripEvent(tx, { tripId: trip.id, type: "PAYOUT_INSTRUCTED", note: `Rihla is paying the driver ${formatMoney(trip.priceMinor, trip.load.currency)}`, actorUserId: uid });
  return payout.id;
}

/** Called by the payments module once Rihla's payout to the driver has completed. */
export async function onPayoutPaid(tx: Db, tripId: string, stage: PayoutStage, payout: PayoutInstruction, actorUserId: string | null): Promise<void> {
  await recordTripEvent(tx, {
    tripId,
    type: "DRIVER_PAID",
    note: `Full freight of ${formatMoney(payout.amountMinor, payout.currency)} paid to the driver by Rihla · ${payout.lenderTxnRef}`,
    actorUserId,
  });
  if (stage === "FULL") {
    const t = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
    if (t.status === "POD_VERIFIED") await transitionTrip(tx, t, "CLOSED", actorUserId, { note: "Driver paid in full. Trip closed." });
  }
  notify({ driverId: payout.driverId }, "Paid in full", `${formatMoney(payout.amountMinor, payout.currency)} · ref ${payout.lenderTxnRef}`);
}

export async function addTripPhoto(actor: Actor, tripId: string, kind: Extract<DocKind, "PICKUP_PHOTO" | "POD">, file: unknown) {
  const trip = await db.trip.findUnique({ where: { id: tripId } });
  if (!trip) throw notFound("Trip not found");
  if (actor.role !== "DRIVER" || trip.driverId !== actor.driverId) throw forbidden();
  if (kind === "PICKUP_PHOTO" && trip.status !== "AT_PICKUP") throw badRequest("Pickup photos are taken at the pickup point.");
  if (kind === "POD" && trip.status !== "AT_DROP") throw badRequest("Proof of delivery is uploaded at the drop point.");
  const doc = await saveDocument({
    file,
    label: kind === "POD" ? "Proof of delivery" : "Pickup photo",
    ownerType: "TRIP",
    ownerId: tripId,
    kind,
    uploadedById: actor.userId,
    countryCode: trip.countryCode,
  });
  await recordTripEvent(db, { tripId, type: kind === "POD" ? "POD_UPLOADED" : "PICKUP_PHOTO_UPLOADED", note: kind === "POD" ? "Proof of delivery uploaded" : "Pickup photo uploaded", actorUserId: actor.userId });
  return doc;
}

// ---------------------------------------------------------------- queries

export async function listTripsForAgency(orgId: string) {
  return db.trip.findMany({
    where: { load: { agencyOrgId: orgId } },
    orderBy: { createdAt: "desc" },
    include: { load: true, driver: true, drawdown: true },
    take: 200,
  });
}

export async function listTripsForDriver(driverId: string) {
  return db.trip.findMany({ where: { driverId }, orderBy: { createdAt: "desc" }, include: { load: { include: { agency: true } }, payouts: true }, take: 200 });
}

export async function activeTripForDriver(driverId: string) {
  return db.trip.findFirst({ where: { driverId, status: { in: ACTIVE_TRIP_STATUSES } }, include: { load: true } });
}

export async function hasActiveTrip(tx: Db, driverId: string): Promise<boolean> {
  return (await tx.trip.count({ where: { driverId, status: { in: ACTIVE_TRIP_STATUSES } } })) > 0;
}

export async function listTripsAdmin(f: { q?: string; status?: string; agencyId?: string; driverId?: string; from?: string; to?: string }) {
  const where: Prisma.TripWhereInput = {};
  if (f.status) where.status = f.status as TripStatus;
  if (f.driverId) where.driverId = f.driverId;
  const loadWhere: Prisma.LoadWhereInput = {};
  if (f.agencyId) loadWhere.agencyOrgId = f.agencyId;
  if (f.q) {
    loadWhere.OR = [
      { pickupAddress: { contains: f.q, mode: "insensitive" } },
      { dropAddress: { contains: f.q, mode: "insensitive" } },
      { goodsType: { contains: f.q, mode: "insensitive" } },
      { agency: { name: { contains: f.q, mode: "insensitive" } } },
    ];
  }
  if (Object.keys(loadWhere).length) where.load = loadWhere;
  if (f.from || f.to) where.createdAt = { ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lte: new Date(`${f.to}T23:59:59Z`) } : {}) };
  return db.trip.findMany({ where, orderBy: { createdAt: "desc" }, include: { load: { include: { agency: true } }, driver: true, drawdown: true }, take: 300 });
}

export async function tripPayouts(tripId: string) {
  return payoutsForTrip(tripId);
}

/** Worker step: auto-confirm deliveries after the confirmation window (default 24 h). */
export async function autoConfirmDeliveries(): Promise<void> {
  const cutoff = new Date(Date.now() - config().CONFIRM_WINDOW_HOURS * 3600_000);
  const due = await db.trip.findMany({ where: { status: "DELIVERED", deliveredAt: { lte: cutoff } }, include: { load: true }, take: 20 });
  for (const trip of due) {
    let next: { payoutId?: string; disbursementId?: string } = {};
    await db
      .$transaction(async (tx) => {
        const t = await transitionTrip(tx, trip, "POD_VERIFIED", null, { note: `Auto-confirmed after ${config().CONFIRM_WINDOW_HOURS} h without a dispute` });
        next = await releaseDriverPayment(tx, { ...t, load: trip.load }, null);
      })
      .catch((e) => console.error("[trips] auto-confirm failed", e));
    if (next.payoutId) await dispatchPayout(next.payoutId);
    if (next.disbursementId) await dispatchDisbursement(next.disbursementId);
  }
}
