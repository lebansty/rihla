import "server-only";
import { timingSafeEqual } from "crypto";
import type { Collection, CollectionPurpose, CollectionSource, CollectionStatus, Load } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { conflict, notFound } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import { Accounts, postTransaction } from "@/modules/ledger/service";
import { fakeRef, lender } from "./lender";
import { assertCollectionTransition, collectionStatusForTabby, netHeld } from "./collectionMachine";
import { tabby, TABBY_REJECTION_TEXT, TabbyError } from "./tabby";

/**
 * Money INTO Rihla. Three sources:
 *  - AGENCY_DIRECT: the agency pays Rihla when posting a "Direct" load (and tops up when awarding a higher bid);
 *  - TABBY: the agency checks out with Tabby; Tabby settles to Rihla when we capture (at driver assignment);
 *  - FINANCE_PARTNER: Pay Later — the partner disburses the freight to Rihla once delivery is confirmed.
 * Rihla then pays the driver 100% from these funds (PayoutInstruction). Everything is simulated except a Tabby
 * sandbox checkout when TABBY_MODE=sandbox.
 */

export const collectionKeys = {
  prepay: (loadId: string) => `load:${loadId}:prepay`,
  topUp: (bidId: string) => `bid:${bidId}:topup`,
  disburse: (tripId: string) => `trip:${tripId}:disburse`,
};

async function insertCollection(
  tx: Db,
  data: {
    loadId: string;
    tripId?: string | null;
    bidId?: string | null;
    source: CollectionSource;
    purpose: CollectionPurpose;
    status: CollectionStatus;
    amountMinor: number;
    receivedMinor?: number;
    currency: string;
    idempotencyKey: string;
    providerRef?: string | null;
    receivedAt?: Date | null;
    countryCode: string;
  },
  actorUserId: string | null,
): Promise<{ collection: Collection; created: boolean }> {
  // INSERT … ON CONFLICT DO NOTHING: never raise a unique violation inside a Postgres transaction.
  const { count } = await tx.collection.createMany({ data: [data], skipDuplicates: true });
  const collection = await tx.collection.findUniqueOrThrow({ where: { idempotencyKey: data.idempotencyKey } });
  if (count > 0) await writeAudit(tx, { actorUserId, action: "COLLECTION_CREATED", entityType: "Collection", entityId: collection.id, after: collection });
  return { collection, created: count > 0 };
}

/** Guarded status change: only applies if the row is still in the status we read. Returns null if someone else moved it. */
async function moveCollection(tx: Db, c: Collection, to: CollectionStatus, actorUserId: string | null, data: Partial<Collection> = {}): Promise<Collection | null> {
  assertCollectionTransition(c.status, to);
  const res = await tx.collection.updateMany({ where: { id: c.id, status: c.status, receivedMinor: c.receivedMinor, refundedMinor: c.refundedMinor }, data: { status: to, ...data } });
  if (res.count === 0) return null;
  const after = await tx.collection.findUniqueOrThrow({ where: { id: c.id } });
  await writeAudit(tx, { actorUserId, action: `COLLECTION_${to}`, entityType: "Collection", entityId: c.id, before: { status: c.status }, after: { status: to, ...data } });
  return after;
}

async function logTripEvent(tx: Db, tripId: string | null, type: string, note: string, actorUserId: string | null) {
  if (!tripId) return;
  const { recordTripEvent } = await import("@/modules/trips/service");
  await recordTripEvent(tx, { tripId, type, note, actorUserId });
}

async function tripIdForLoad(tx: Db, loadId: string): Promise<string | null> {
  return (await tx.trip.findUnique({ where: { loadId }, select: { id: true } }))?.id ?? null;
}

/** Money the agency (directly or via Tabby) has paid Rihla for this load and Rihla still holds. */
export async function heldForLoad(tx: Db, loadId: string): Promise<number> {
  const rows = await tx.collection.findMany({ where: { loadId, source: { in: ["AGENCY_DIRECT", "TABBY"] }, status: "RECEIVED" } });
  return rows.reduce((s, c) => s + netHeld(c), 0);
}

export async function collectionsForLoad(loadId: string, tx: Db = db): Promise<Collection[]> {
  return tx.collection.findMany({ where: { loadId }, orderBy: { createdAt: "asc" } });
}

// ------------------------------------------------------------------ direct (agency → Rihla, simulated)

/** Agency pays Rihla (simulated, instant). Idempotent on `key`. */
export async function recordDirectPayment(
  tx: Db,
  input: { load: Pick<Load, "id" | "currency" | "countryCode">; amountMinor: number; purpose: CollectionPurpose; bidId?: string; key: string; actorUserId: string | null },
): Promise<Collection> {
  const now = new Date();
  const { collection, created } = await insertCollection(
    tx,
    {
      loadId: input.load.id,
      tripId: await tripIdForLoad(tx, input.load.id),
      bidId: input.bidId ?? null,
      source: "AGENCY_DIRECT",
      purpose: input.purpose,
      status: "RECEIVED",
      amountMinor: input.amountMinor,
      receivedMinor: input.amountMinor,
      currency: input.load.currency,
      idempotencyKey: input.key,
      providerRef: fakeRef("RIH-COL"),
      receivedAt: now,
      countryCode: input.load.countryCode,
    },
    input.actorUserId,
  );
  if (created) {
    await postTransaction(tx, {
      refType: "Collection",
      refId: collection.id,
      currency: collection.currency,
      countryCode: collection.countryCode,
      memo: `Agency paid Rihla ${formatMoney(collection.amountMinor, collection.currency)} (${collection.providerRef})`,
      lines: [
        { account: Accounts.fundsHeld, debitMinor: collection.amountMinor },
        { account: Accounts.agencyPrepayment(input.load.id), creditMinor: collection.amountMinor },
      ],
    });
  }
  return collection;
}

/**
 * Give money back to the agency for a load (cancellation, or a bid awarded below the posted price).
 * Direct payments are refunded inside this transaction; Tabby refunds/closures need the Tabby API, so their ids are
 * returned to run after commit (the worker retries them too).
 */
export async function refundLoadMoney(
  tx: Db,
  input: { loadId: string; amountMinor: number | "ALL"; reason: string; actorUserId: string | null },
): Promise<{ tabbyRefunds: { collectionId: string; amountMinor: number }[]; tabbyCloses: string[] }> {
  const rows = await tx.collection.findMany({ where: { loadId: input.loadId, source: { in: ["AGENCY_DIRECT", "TABBY"] }, status: { in: ["RECEIVED", "AUTHORIZED"] } }, orderBy: { createdAt: "desc" } });
  let left = input.amountMinor === "ALL" ? Number.MAX_SAFE_INTEGER : input.amountMinor;
  const out = { tabbyRefunds: [] as { collectionId: string; amountMinor: number }[], tabbyCloses: [] as string[] };
  for (const c of rows) {
    if (c.status === "AUTHORIZED") {
      if (input.amountMinor === "ALL") out.tabbyCloses.push(c.id);
      continue;
    }
    if (left <= 0) break;
    const amt = Math.min(left, netHeld(c));
    if (amt <= 0) continue;
    left -= amt;
    if (c.source === "TABBY") {
      out.tabbyRefunds.push({ collectionId: c.id, amountMinor: amt });
      continue;
    }
    await applyRefund(tx, c, amt, input.reason, input.actorUserId, fakeRef("RIH-RFD"));
  }
  return out;
}

async function applyRefund(tx: Db, c: Collection, amountMinor: number, reason: string, actorUserId: string | null, ref: string): Promise<void> {
  const refunded = c.refundedMinor + amountMinor;
  const to: CollectionStatus = refunded >= c.receivedMinor ? "REFUNDED" : "RECEIVED";
  const moved = await moveCollection(tx, c, to, actorUserId, { refundedMinor: refunded });
  if (!moved) throw conflict("This payment was just updated. Try again.");
  await postTransaction(tx, {
    refType: "Collection",
    refId: c.id,
    currency: c.currency,
    countryCode: c.countryCode,
    memo: `Refund to agency ${formatMoney(amountMinor, c.currency)}: ${reason} (${ref})`,
    lines: [
      { account: Accounts.agencyPrepayment(c.loadId), debitMinor: amountMinor },
      { account: Accounts.fundsHeld, creditMinor: amountMinor },
    ],
  });
  await logTripEvent(tx, c.tripId ?? (await tripIdForLoad(tx, c.loadId)), "REFUNDED", `${formatMoney(amountMinor, c.currency)} refunded to the agency${c.source === "TABBY" ? " via Tabby" : ""} · ${reason}`, actorUserId);
}

// ------------------------------------------------------------------ finance partner → Rihla (Pay Later, at delivery)

export async function requestPartnerDisbursement(tx: Db, input: { tripId: string; loadId: string; amountMinor: number; currency: string; countryCode: string; actorUserId: string | null }): Promise<Collection> {
  const { collection } = await insertCollection(
    tx,
    {
      loadId: input.loadId,
      tripId: input.tripId,
      source: "FINANCE_PARTNER",
      purpose: "DISBURSEMENT",
      status: "CREATED",
      amountMinor: input.amountMinor,
      currency: input.currency,
      idempotencyKey: collectionKeys.disburse(input.tripId),
      countryCode: input.countryCode,
    },
    input.actorUserId,
  );
  return collection;
}

/** Ask the finance partner to pay the freight into Rihla's account. Safe to call repeatedly (atomic claim). */
export async function dispatchDisbursement(collectionId: string): Promise<void> {
  const claimed = await db.collection.updateMany({ where: { id: collectionId, status: "CREATED", source: "FINANCE_PARTNER" }, data: { status: "PROCESSING" } });
  if (claimed.count === 0) return;
  const c = await db.collection.findUniqueOrThrow({ where: { id: collectionId } });
  const dd = c.tripId ? await db.drawdown.findUnique({ where: { tripId: c.tripId } }) : null;
  const adapter = lender();
  try {
    const res = await adapter.requestDisbursement({ collectionId: c.id, lenderLoanRef: dd?.lenderLoanRef ?? null, amountMinor: c.amountMinor, currency: c.currency });
    if (res.status === "FAILED") {
      await db.collection.update({ where: { id: c.id }, data: { status: "FAILED", providerRef: res.ref, failureReason: res.failureReason ?? "Declined by finance partner" } });
      return;
    }
    const auto = adapter.simulated && config().DEMO_MODE ? new Date(Date.now() + config().PAYOUT_AUTO_COMPLETE_MS) : null;
    await db.collection.update({ where: { id: c.id }, data: { providerRef: res.ref, autoProcessAt: auto, failureReason: null } });
    if (res.status === "RECEIVED") await completeDisbursement(c.id, null);
  } catch (e) {
    console.error("[payments] disbursement dispatch failed, will retry", e);
    await db.collection.update({ where: { id: c.id }, data: { status: "CREATED", failureReason: (e as Error).message.slice(0, 300) } });
  }
}

/** The partner's money arrived in Rihla's account → loan "Disbursed" → Rihla pays the driver. Idempotent. */
export async function completeDisbursement(collectionId: string, actorUserId: string | null): Promise<void> {
  const c0 = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c0 || c0.source !== "FINANCE_PARTNER") throw notFound("Disbursement not found");
  if (c0.status === "RECEIVED") return;
  if (c0.status === "CREATED") await dispatchDisbursement(collectionId);

  let payoutId: string | null = null;
  await db.$transaction(async (tx) => {
    const c = await tx.collection.findUniqueOrThrow({ where: { id: collectionId } });
    if (c.status !== "PROCESSING") return;
    const moved = await moveCollection(tx, c, "RECEIVED", actorUserId, { receivedMinor: c.amountMinor, receivedAt: new Date(), autoProcessAt: null });
    if (!moved) return;
    await postTransaction(tx, {
      refType: "Collection",
      refId: c.id,
      currency: c.currency,
      countryCode: c.countryCode,
      memo: `Demo Finance Partner disbursed the freight to Rihla (${c.providerRef ?? ""})`,
      lines: [
        { account: Accounts.fundsHeld, debitMinor: c.amountMinor },
        { account: Accounts.settlement, creditMinor: c.amountMinor },
      ],
    });
    const { onDisbursed } = await import("@/modules/credit/service");
    await onDisbursed(tx, c.tripId!, actorUserId);
    await logTripEvent(tx, c.tripId, "FUNDS_RECEIVED", `Demo Finance Partner paid ${formatMoney(c.amountMinor, c.currency)} to Rihla · ${c.providerRef ?? ""}`, actorUserId);
    const { payDriverFromRihla } = await import("@/modules/trips/service");
    payoutId = await payDriverFromRihla(tx, c.tripId!, actorUserId);
  });
  if (payoutId) {
    const { dispatchPayout } = await import("./service");
    await dispatchPayout(payoutId);
  }
}

// ------------------------------------------------------------------ Tabby

export interface TabbyCheckoutInput {
  load: Pick<Load, "id" | "currency" | "countryCode" | "pickupAddress" | "dropAddress">;
  purpose: "POSTING" | "AWARD";
  bidId?: string;
  amountMinor: number;
  buyer: { name: string; email: string; phone: string };
  lang: "en" | "ar";
  registeredSince: Date;
  actorUserId: string;
}

export type TabbyCheckoutResult = { collectionId: string; url: string | null; rejection: string | null };

const shortPlace = (a: string) => a.split(",")[0].trim();
const cityOf = (a: string) => {
  const parts = a.split(",").map((s) => s.trim());
  return parts.length > 1 ? parts[parts.length - 2] : parts[0];
};

/** Create a Collection and a Tabby checkout session for it. Returns where to send the agency. */
export async function startTabbyCheckout(input: TabbyCheckoutInput): Promise<TabbyCheckoutResult> {
  const scope = input.purpose === "AWARD" ? `bid:${input.bidId}` : `load:${input.load.id}`;
  const attempt = (await db.collection.count({ where: { idempotencyKey: { startsWith: `${scope}:tabby:` } } })) + 1;
  const { collection } = await insertCollection(
    db,
    {
      loadId: input.load.id,
      tripId: await tripIdForLoad(db, input.load.id),
      bidId: input.bidId ?? null,
      source: "TABBY",
      purpose: input.purpose,
      status: "CREATED",
      amountMinor: input.amountMinor,
      currency: input.load.currency,
      idempotencyKey: `${scope}:tabby:${attempt}`,
      countryCode: input.load.countryCode,
    },
    input.actorUserId,
  );
  const base = config().APP_URL.replace(/\/$/, "");
  const back = (r: string) => `${base}/api/payments/tabby/return?c=${collection.id}&r=${r}`;
  try {
    const session = await tabby().createSession({
      amountMinor: input.amountMinor,
      currency: input.load.currency as "AED" | "SAR",
      lang: input.lang,
      buyer: input.buyer,
      shippingAddress: { city: cityOf(input.load.dropAddress), address: input.load.dropAddress.slice(0, 250), zip: "00000" },
      referenceId: collection.id,
      description: `Rihla freight ${shortPlace(input.load.pickupAddress)} → ${shortPlace(input.load.dropAddress)}`,
      item: { title: `Freight: ${shortPlace(input.load.pickupAddress)} → ${shortPlace(input.load.dropAddress)}`.slice(0, 250), category: "Freight & logistics" },
      registeredSince: input.registeredSince,
      urls: { success: back("success"), cancel: back("cancel"), failure: back("failure") },
    });
    if (session.status !== "created" || !session.webUrl) {
      const reason = TABBY_REJECTION_TEXT[session.rejectionReason ?? "not_available"] ?? TABBY_REJECTION_TEXT.not_available;
      await db.collection.update({ where: { id: collection.id }, data: { status: "FAILED", providerRef: session.paymentId, providerStatus: "REJECTED", failureReason: reason } });
      return { collectionId: collection.id, url: null, rejection: reason };
    }
    await db.collection.update({ where: { id: collection.id }, data: { providerRef: session.paymentId, checkoutUrl: session.webUrl } });
    return { collectionId: collection.id, url: session.webUrl, rejection: null };
  } catch (e) {
    const msg = e instanceof TabbyError && e.status === 429 ? "Tabby is busy. Please try again in a few seconds." : "Couldn't reach Tabby. Please try again.";
    console.error("[tabby] create session failed", e);
    await db.collection.update({ where: { id: collection.id }, data: { status: "FAILED", failureReason: msg } });
    return { collectionId: collection.id, url: null, rejection: msg };
  }
}

/**
 * Re-read a Tabby payment from Tabby and apply its status. Used by the return redirect, the webhook and the worker:
 * redirects and webhook payloads are never trusted on their own. Forward-only and idempotent.
 */
export async function syncTabbyCollection(collectionId: string): Promise<Collection> {
  const c0 = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c0 || c0.source !== "TABBY") throw notFound("Payment not found");
  if (!c0.providerRef || ["FAILED", "CANCELLED", "REFUNDED"].includes(c0.status)) return c0;
  const p = await tabby().getPayment(c0.providerRef);
  const target = collectionStatusForTabby(p);
  const afterCommit: Array<() => Promise<void>> = [];

  const result = await db.$transaction(async (tx) => {
    const c = await tx.collection.findUniqueOrThrow({ where: { id: collectionId } });
    await tx.collection.update({ where: { id: c.id }, data: { providerStatus: p.status } });
    if (target === c.status || target === "CREATED") return c;

    if ((target === "AUTHORIZED" || target === "RECEIVED") && c.status === "CREATED") {
      const auth = await moveCollection(tx, c, "AUTHORIZED", null, { authorizedAt: new Date(), providerStatus: p.status });
      if (!auth) return c;
      afterCommit.push(...(await onTabbyAuthorized(tx, auth)));
      if (target === "AUTHORIZED") return auth;
      return (await markTabbyReceived(tx, auth, p.capturedMinor)) ?? auth;
    }
    if (target === "RECEIVED" && c.status === "AUTHORIZED") return (await markTabbyReceived(tx, c, p.capturedMinor)) ?? c;
    if ((target === "FAILED" || target === "CANCELLED") && (c.status === "CREATED" || c.status === "AUTHORIZED")) {
      const moved = await moveCollection(tx, c, target, null, { providerStatus: p.status, failureReason: target === "FAILED" ? "Tabby declined the payment" : "Tabby checkout was not completed" });
      if (moved && c.purpose === "AWARD" && c.bidId) {
        const { revertTabbyAward } = await import("@/modules/marketplace/bids");
        await revertTabbyAward(tx, c.bidId);
      }
      if (moved) await logTripEvent(tx, c.tripId, "TABBY_" + target, target === "FAILED" ? "Tabby declined the payment" : "Tabby checkout cancelled or expired", null);
      return moved ?? c;
    }
    return c;
  });
  for (const fn of afterCommit) await fn().catch((e) => console.error("[tabby] after-commit step failed", e));
  return result;
}

/** A Tabby payment was authorized: a posted load goes live for drivers, or an above-price award completes. */
async function onTabbyAuthorized(tx: Db, c: Collection): Promise<Array<() => Promise<void>>> {
  if (c.purpose === "AWARD" && c.bidId) {
    const { completeTabbyAward } = await import("@/modules/marketplace/bids");
    return completeTabbyAward(tx, c);
  }
  const trip = await tx.trip.findUnique({ where: { loadId: c.loadId } });
  if (trip?.status === "AWAITING_PAYMENT") {
    const { transitionTrip } = await import("@/modules/trips/service");
    await transitionTrip(tx, trip, "POSTED", null, { note: `Tabby payment of ${formatMoney(c.amountMinor, c.currency)} authorized — load is live for drivers` });
  }
  return [];
}

async function markTabbyReceived(tx: Db, c: Collection, capturedMinor: number): Promise<Collection | null> {
  const moved = await moveCollection(tx, c, "RECEIVED", null, { receivedMinor: capturedMinor, receivedAt: new Date() });
  if (!moved) return null;
  await postTransaction(tx, {
    refType: "Collection",
    refId: c.id,
    currency: c.currency,
    countryCode: c.countryCode,
    memo: `Tabby settled ${formatMoney(capturedMinor, c.currency)} to Rihla (payment ${c.providerRef})`,
    lines: [
      { account: Accounts.fundsHeld, debitMinor: capturedMinor },
      { account: Accounts.agencyPrepayment(c.loadId), creditMinor: capturedMinor },
    ],
  });
  await logTripEvent(tx, c.tripId ?? (await tripIdForLoad(tx, c.loadId)), "FUNDS_RECEIVED", `Tabby payment captured: ${formatMoney(capturedMinor, c.currency)} received by Rihla`, null);
  return moved;
}

/** Capture `amountMinor` of an authorized Tabby payment (driver assigned). Closes the uncaptured rest. Idempotent. */
export async function captureTabby(collectionId: string, amountMinor: number): Promise<void> {
  const c = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c || c.source !== "TABBY" || c.status !== "AUTHORIZED" || !c.providerRef) return;
  const p = await tabby().capture(c.providerRef, amountMinor, c.currency, `collection:${c.id}:capture`);
  await db.$transaction(async (tx) => {
    const fresh = await tx.collection.findUniqueOrThrow({ where: { id: c.id } });
    if (fresh.status === "AUTHORIZED") await markTabbyReceived(tx, fresh, p.capturedMinor || amountMinor);
    await tx.collection.update({ where: { id: c.id }, data: { providerStatus: p.status } });
  });
  if (amountMinor < c.amountMinor && p.status === "AUTHORIZED") {
    await tabby()
      .close(c.providerRef)
      .then((x) => db.collection.update({ where: { id: c.id }, data: { providerStatus: x.status } }))
      .catch((e) => console.error("[tabby] close after partial capture failed", e));
  }
}

/** Cancel an authorization that will not be captured (load cancelled, or replaced by a new award checkout). */
export async function closeTabby(collectionId: string, reason: string): Promise<void> {
  const c = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c || c.source !== "TABBY" || !["AUTHORIZED", "CREATED"].includes(c.status)) return;
  if (c.providerRef && c.status === "AUTHORIZED") {
    try {
      await tabby().close(c.providerRef);
    } catch (e) {
      if (!(e instanceof TabbyError && e.status === 400)) throw e; // 400 = already closed
    }
  }
  await db.$transaction(async (tx) => {
    const fresh = await tx.collection.findUniqueOrThrow({ where: { id: c.id } });
    if (fresh.status === "AUTHORIZED" || fresh.status === "CREATED") {
      await moveCollection(tx, fresh, "CANCELLED", null, { providerStatus: "CLOSED", failureReason: reason });
      await logTripEvent(tx, fresh.tripId ?? (await tripIdForLoad(tx, fresh.loadId)), "TABBY_CLOSED", `Tabby authorization of ${formatMoney(fresh.amountMinor, fresh.currency)} released: ${reason}`, null);
    }
  });
}

/** Refund captured Tabby money to the agency. */
export async function refundTabby(collectionId: string, amountMinor: number, reason: string): Promise<void> {
  const c = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c || c.source !== "TABBY" || c.status !== "RECEIVED" || !c.providerRef) return;
  const amt = Math.min(amountMinor, netHeld(c));
  if (amt <= 0) return;
  // Reference = what the refunded total will be, so a retry of the same refund is the same request to Tabby.
  await tabby().refund(c.providerRef, amt, c.currency, `collection:${c.id}:refund:${c.refundedMinor + amt}`, reason);
  await db.$transaction(async (tx) => {
    const fresh = await tx.collection.findUniqueOrThrow({ where: { id: c.id } });
    if (fresh.refundedMinor === c.refundedMinor) await applyRefund(tx, fresh, amt, reason, null, `Tabby ${c.providerRef}`);
  });
}

export async function runTabbyAfterCommit(work: { tabbyRefunds: { collectionId: string; amountMinor: number }[]; tabbyCloses: string[] }, reason: string): Promise<void> {
  for (const id of work.tabbyCloses) await closeTabby(id, reason).catch((e) => console.error("[tabby] close failed; worker will retry", e));
  for (const r of work.tabbyRefunds) await refundTabby(r.collectionId, r.amountMinor, reason).catch((e) => console.error("[tabby] refund failed; worker will retry", e));
}

export async function findTabbyCollectionByPaymentId(paymentId: string): Promise<Collection | null> {
  return db.collection.findFirst({ where: { source: "TABBY", providerRef: paymentId } });
}

// ------------------------------------------------------------------ worker

/** Worker step: disbursements (simulated delay / retries) and Tabby reconciliation. */
export async function processCollections(): Promise<void> {
  const now = Date.now();
  const due = await db.collection.findMany({ where: { source: "FINANCE_PARTNER", status: "PROCESSING", autoProcessAt: { lte: new Date(now) } }, take: 20 });
  for (const c of due) await completeDisbursement(c.id, null).catch((e) => console.error("[payments] disbursement complete failed", e));
  const stuck = await db.collection.findMany({ where: { source: "FINANCE_PARTNER", status: "CREATED", updatedAt: { lte: new Date(now - 5000) } }, take: 20 });
  for (const c of stuck) await dispatchDisbursement(c.id);

  if (config().TABBY_MODE === "off") return;
  // Lost redirects: re-check open checkouts with Tabby (every tick for the first minutes; sessions expire after ~30 min).
  const open = await db.collection.findMany({ where: { source: "TABBY", status: "CREATED", providerRef: { not: null }, updatedAt: { lte: new Date(now - 15_000) }, createdAt: { gte: new Date(now - 2 * 3600_000) } }, take: 10 });
  for (const c of open) {
    await syncTabbyCollection(c.id).catch((e) => console.error("[tabby] sync failed", e));
    await db.collection.updateMany({ where: { id: c.id, status: "CREATED" }, data: { updatedAt: new Date() } });
  }
  // Abandoned checkouts older than 2 h: treat as cancelled.
  await db.collection.updateMany({ where: { source: "TABBY", status: "CREATED", createdAt: { lt: new Date(now - 2 * 3600_000) } }, data: { status: "CANCELLED", failureReason: "Checkout not completed" } });

  // Authorized payments whose load got a driver but were not captured yet (capture failed after commit): retry.
  const toCapture = await db.collection.findMany({
    where: { source: "TABBY", status: "AUTHORIZED", load: { trip: { driverId: { not: null }, status: { notIn: ["CANCELLED", "AWAITING_PAYMENT", "POSTED"] } } } },
    include: { load: { include: { trip: true } } },
    take: 10,
  });
  for (const c of toCapture) {
    const trip = c.load.trip!;
    const capturable = await capturableTabbyCollection(c.loadId);
    if (capturable?.id === c.id) await captureTabby(c.id, trip.priceMinor).catch((e) => console.error("[tabby] capture retry failed", e));
    else await closeTabby(c.id, "Replaced by another payment").catch((e) => console.error("[tabby] close retry failed", e));
  }
  // Cancelled loads still holding Tabby money or authorizations: release them.
  const cancelled = await db.collection.findMany({ where: { source: "TABBY", status: { in: ["AUTHORIZED", "RECEIVED"] }, load: { trip: { status: "CANCELLED" } } }, take: 10 });
  for (const c of cancelled) {
    if (c.status === "AUTHORIZED") await closeTabby(c.id, "Load cancelled").catch((e) => console.error("[tabby] close failed", e));
    else await refundTabby(c.id, netHeld(c), "Load cancelled").catch((e) => console.error("[tabby] refund failed", e));
  }
}

/** The Tabby authorization that pays for the trip: the award checkout of the awarded bid if there is one, else the posting one. */
export async function capturableTabbyCollection(loadId: string, tx: Db = db): Promise<Collection | null> {
  const trip = await tx.trip.findUnique({ where: { loadId }, select: { id: true } });
  const awarded = trip ? await tx.bid.findFirst({ where: { loadId, status: "AWARDED" } }) : null;
  const rows = await tx.collection.findMany({ where: { loadId, source: "TABBY", status: "AUTHORIZED" }, orderBy: { createdAt: "desc" } });
  if (awarded) {
    const forBid = rows.find((c) => c.purpose === "AWARD" && c.bidId === awarded.id);
    if (forBid) return forBid;
  }
  return rows.find((c) => c.purpose === "POSTING") ?? null;
}

export async function listCollections(opts: { take?: number } = {}) {
  return db.collection.findMany({ orderBy: { createdAt: "desc" }, take: opts.take ?? 200, include: { load: { include: { agency: true } } } });
}

export async function listDisbursements() {
  return db.collection.findMany({ where: { source: "FINANCE_PARTNER" }, orderBy: { createdAt: "desc" }, take: 200, include: { load: { include: { agency: true } } } });
}

export async function getCollection(id: string) {
  return db.collection.findUnique({ where: { id }, include: { load: { include: { agency: true } } } });
}

// ------------------------------------------------------------------ Tabby entry points (return redirect, webhook, mock page)

/** The agency came back from the Tabby checkout. Never trust the redirect: re-read the payment, then show the load. */
export async function tabbyReturn(collectionId: string, result: string): Promise<string> {
  const c = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c || c.source !== "TABBY") return "/agency/loads";
  const synced = await syncTabbyCollection(c.id).catch((e) => {
    console.error("[tabby] sync on return failed; worker will retry", e);
    return c;
  });
  const outcome = synced.status === "AUTHORIZED" || synced.status === "RECEIVED" ? "authorized" : ["cancel", "failure"].includes(result) ? result : "pending";
  return `/agency/loads/${c.loadId}?tabby=${outcome}`;
}

function sameSecret(a: string, b: string): boolean {
  // Constant-time compare (lengths are compared first; secret length is not sensitive).
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Tabby webhook. Tabby signs nothing; it sends back the header value we registered (X-Auth-Key), so compare it in
 * constant time. The body is only used to find the payment — its status is re-read from Tabby.
 * Returns the HTTP status to answer with (404 makes Tabby retry later, e.g. if the webhook beats our own DB write).
 */
export async function handleTabbyWebhook(authKey: string | null, body: unknown): Promise<200 | 401 | 404 | 400> {
  const secret = config().TABBY_WEBHOOK_SECRET;
  if (!secret || !authKey || !sameSecret(authKey, secret)) return 401;
  const id = typeof body === "object" && body && "id" in body && typeof (body as { id: unknown }).id === "string" ? (body as { id: string }).id : null;
  if (!id) return 400;
  const c = await findTabbyCollectionByPaymentId(id);
  if (!c) return 404;
  await syncTabbyCollection(c.id);
  return 200;
}

/** Load a mock checkout for its page; only the agency that owns the load may see it. */
export async function mockCheckoutFor(actor: { orgId: string | null; role: string }, collectionId: string) {
  if (config().TABBY_MODE !== "mock") throw notFound("Mock checkout is turned off");
  const c = await getCollection(collectionId);
  if (!c || c.source !== "TABBY" || (actor.role !== "ADMIN" && c.load.agencyOrgId !== actor.orgId)) throw notFound("Checkout not found");
  return c;
}

/** A button on the mock checkout page. Returns the merchant URL to send the browser to, like Tabby would. */
export async function decideMockCheckout(actor: { orgId: string | null; role: string }, collectionId: string, decision: "approve" | "reject" | "cancel"): Promise<string> {
  const c = await mockCheckoutFor(actor, collectionId);
  const { mockDecide } = await import("./tabby/mock");
  await mockDecide(c.id, decision);
  const r = decision === "approve" ? "success" : decision === "reject" ? "failure" : "cancel";
  return `/api/payments/tabby/return?c=${c.id}&r=${r}&payment_id=${encodeURIComponent(c.providerRef ?? "")}`;
}
