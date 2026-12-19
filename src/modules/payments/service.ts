import "server-only";
import { type PayoutInstruction, type PayoutStage } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/http";
import { Accounts, postTransaction } from "@/modules/ledger/service";
import { lender } from "./lender";

/** One payout per trip per stage. Retrying with the same key can never create a second payout. */
export function payoutKey(tripId: string, stage: PayoutStage): string {
  return `trip:${tripId}:${stage.toLowerCase()}`;
}

export async function createPayoutInstruction(
  tx: Db,
  input: {
    tripId: string;
    drawdownId: string | null;
    driverId: string;
    stage: PayoutStage;
    amountMinor: number;
    currency: string;
    countryCode: string;
    actorUserId: string | null;
  },
): Promise<{ payout: PayoutInstruction; created: boolean }> {
  const idempotencyKey = payoutKey(input.tripId, input.stage);
  const existing = await tx.payoutInstruction.findUnique({ where: { idempotencyKey } });
  if (existing) return { payout: existing, created: false };
  // INSERT … ON CONFLICT DO NOTHING: a concurrent duplicate is skipped instead of raising a
  // unique violation, which in Postgres would abort the surrounding transaction.
  const { count } = await tx.payoutInstruction.createMany({
    data: [
      {
        tripId: input.tripId,
        drawdownId: input.drawdownId,
        driverId: input.driverId,
        stage: input.stage,
        amountMinor: input.amountMinor,
        currency: input.currency,
        countryCode: input.countryCode,
        idempotencyKey,
      },
    ],
    skipDuplicates: true,
  });
  const payout = await tx.payoutInstruction.findUniqueOrThrow({ where: { idempotencyKey } });
  if (count === 0) return { payout, created: false };
  await writeAudit(tx, {
    actorUserId: input.actorUserId,
    action: "PAYOUT_INSTRUCTION_CREATED",
    entityType: "PayoutInstruction",
    entityId: payout.id,
    after: payout,
  });
  return { payout, created: true };
}

/** Send a PENDING instruction to the finance partner. Safe to call repeatedly: it atomically claims the row first. */
export async function dispatchPayout(payoutId: string): Promise<void> {
  const claimed = await db.payoutInstruction.updateMany({
    where: { id: payoutId, status: "PENDING" },
    data: { status: "PROCESSING" },
  });
  if (claimed.count === 0) return;
  const p = await db.payoutInstruction.findUniqueOrThrow({ where: { id: payoutId }, include: { driver: { include: { user: true } } } });
  const adapter = lender();
  try {
    const res = await adapter.sendPayoutInstruction({
      idempotencyKey: p.idempotencyKey,
      payoutId: p.id,
      amountMinor: p.amountMinor,
      currency: p.currency,
      beneficiary: { driverId: p.driverId, name: p.driver.name, phone: p.driver.user.phone },
      narration: "Rihla freight trip",
    });
    if (res.status === "FAILED") {
      await db.payoutInstruction.update({ where: { id: p.id }, data: { status: "FAILED", lenderTxnRef: res.lenderTxnRef, failureReason: res.failureReason ?? "Rejected by finance partner" } });
      return;
    }
    const auto = adapter.simulated && config().DEMO_MODE ? new Date(Date.now() + config().PAYOUT_AUTO_COMPLETE_MS) : null;
    await db.payoutInstruction.update({ where: { id: p.id }, data: { lenderTxnRef: res.lenderTxnRef, autoProcessAt: auto, failureReason: null } });
    if (res.status === "PAID") await completePayout(p.id, null);
  } catch (e) {
    console.error("[payments] dispatch failed, will retry", e);
    await db.payoutInstruction.update({ where: { id: p.id }, data: { status: "PENDING", failureReason: (e as Error).message.slice(0, 300) } });
  }
}

/** Mark a payout as paid by the finance partner and cascade to the loan and trip. Idempotent. */
export async function completePayout(payoutId: string, actorUserId: string | null, utr?: string): Promise<PayoutInstruction> {
  const p0 = await db.payoutInstruction.findUnique({ where: { id: payoutId } });
  if (!p0) throw notFound("Payout not found");
  if (p0.status === "PAID") return p0;
  // Manual "Pay now" on a not-yet-dispatched payout: dispatch first so it gets a lender reference.
  if (p0.status === "PENDING") await dispatchPayout(payoutId);

  const { onPayoutPaid: creditOnPaid } = await import("@/modules/credit/service");
  const { onPayoutPaid: tripOnPaid } = await import("@/modules/trips/service");

  return db.$transaction(async (tx) => {
    const done = await tx.payoutInstruction.updateMany({
      where: { id: payoutId, status: "PROCESSING" },
      data: { status: "PAID", paidAt: new Date(), autoProcessAt: null, ...(utr ? { lenderTxnRef: utr } : {}) },
    });
    const p = await tx.payoutInstruction.findUniqueOrThrow({ where: { id: payoutId } });
    if (done.count === 0) return p;
    await postTransaction(tx, {
      refType: "PayoutInstruction",
      refId: p.id,
      currency: p.currency,
      countryCode: p.countryCode,
      memo: `Freight paid to driver in full by finance partner (${p.lenderTxnRef})`,
      lines: [
        { account: Accounts.driverPayable(p.tripId), debitMinor: p.amountMinor },
        { account: Accounts.settlement, creditMinor: p.amountMinor },
      ],
    });
    await writeAudit(tx, { actorUserId, action: "PAYOUT_PAID", entityType: "PayoutInstruction", entityId: p.id, before: { status: "PROCESSING" }, after: p });
    if (p.drawdownId) await creditOnPaid(tx, p.drawdownId, p.stage, actorUserId);
    await tripOnPaid(tx, p.tripId, p.stage, p, actorUserId);
    return p;
  });
}

/** Background worker step: finish simulated payouts whose delay has elapsed; poll real (test-mode) ones; retry stuck ones. */
export async function processPayouts(): Promise<void> {
  const now = new Date();
  const due = await db.payoutInstruction.findMany({ where: { status: "PROCESSING", autoProcessAt: { lte: now } }, take: 20 });
  for (const p of due) await completePayout(p.id, null).catch((e) => console.error("[payments] auto-complete failed", e));

  const stuck = await db.payoutInstruction.findMany({
    where: { status: "PENDING", updatedAt: { lte: new Date(now.getTime() - 10_000) } },
    take: 20,
  });
  for (const p of stuck) await dispatchPayout(p.id);

  const adapter = lender();
  if (!adapter.simulated) {
    const open = await db.payoutInstruction.findMany({
      where: { status: "PROCESSING", lenderTxnRef: { not: null }, updatedAt: { lte: new Date(now.getTime() - 5_000) } },
      take: 10,
    });
    for (const p of open) {
      try {
        const s = await adapter.getPayoutStatus(p.lenderTxnRef!);
        if (s.status === "PAID") await completePayout(p.id, null);
        else if (s.status === "FAILED") await db.payoutInstruction.update({ where: { id: p.id }, data: { status: "FAILED", failureReason: s.failureReason ?? "Failed" } });
        else await db.payoutInstruction.update({ where: { id: p.id }, data: { updatedAt: new Date() } });
      } catch (e) {
        console.error("[payments] status poll failed", e);
      }
    }
  }
}

export async function payoutsForTrip(tripId: string): Promise<PayoutInstruction[]> {
  return db.payoutInstruction.findMany({ where: { tripId }, orderBy: { createdAt: "asc" } });
}

export async function payoutsForDriver(driverId: string) {
  return db.payoutInstruction.findMany({
    where: { driverId },
    orderBy: { createdAt: "desc" },
    include: { trip: { include: { load: true } } },
  });
}

export async function listPayouts(opts: { status?: string; take?: number } = {}) {
  return db.payoutInstruction.findMany({
    where: opts.status ? { status: opts.status as PayoutInstruction["status"] } : {},
    orderBy: { createdAt: "desc" },
    take: opts.take ?? 200,
    include: { driver: true, trip: { include: { load: { include: { agency: true } } } } },
  });
}
