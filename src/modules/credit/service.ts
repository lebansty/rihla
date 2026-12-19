import "server-only";
import type { CreditLine, Drawdown, DrawdownStatus, PayoutStage } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config, feeTable } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { Accounts, postTransaction } from "@/modules/ledger/service";
import { lender, fakeRef } from "@/modules/payments/lender";
import { assertDrawdownTransition } from "./drawdownMachine";
import { addDays, buildKeyFacts, feeBpsFor, financeFee, isTenor, type KeyFacts } from "./fees";
import { summarizeCredit, type CreditSummary } from "./math";

export async function getCreditLine(orgId: string): Promise<CreditLine | null> {
  return db.creditLine.findUnique({ where: { orgId } });
}

export async function getCreditSummary(orgId: string, tx: Db = db): Promise<(CreditSummary & { currency: string; allowedTenors: number[] }) | null> {
  const line = await tx.creditLine.findUnique({ where: { orgId }, include: { drawdowns: { select: { status: true, principalMinor: true } } } });
  if (!line) return null;
  const { pendingPayLaterMinor } = await import("@/modules/marketplace/service");
  const pending = await pendingPayLaterMinor(orgId, tx);
  return { ...summarizeCredit(line.limitMinor, line.drawdowns, pending), currency: line.currency, allowedTenors: line.allowedTenors };
}

export function keyFactsFor(principalMinor: number, tenorDays: number, expectedDeliveryDate: Date): KeyFacts {
  return buildKeyFacts({
    principalMinor,
    tenorDays,
    expectedDeliveryDate,
    lateFeeBpsPerMonth: config().LATE_FEE_BPS_PER_MONTH,
    table: feeTable(),
  });
}

/** Check a new Pay Later booking against the agency's credit line. Throws a clear error if it can't be financed. */
export async function assertCanFinance(orgId: string, priceMinor: number, tenorDays: number, currency: string, tx: Db = db): Promise<void> {
  const s = await getCreditSummary(orgId, tx);
  if (!s) throw badRequest("Rihla Pay Later is not enabled for your company yet.", "NO_CREDIT_LINE");
  if (s.currency !== currency) throw badRequest(`Your credit line is in ${s.currency}; price the load in ${s.currency} to use Pay Later.`);
  if (!isTenor(tenorDays) || !s.allowedTenors.includes(tenorDays)) throw badRequest(`A ${tenorDays}-day tenor is not available on your credit line.`);
  if (priceMinor > s.bookableMinor) throw badRequest("The price is more than your available Pay Later credit. Choose 'Pay directly' or lower the price.", "CREDIT_EXCEEDED");
}

/** Create the loan request when a driver is assigned to a Pay Later load (inside the accept transaction). */
export async function createDrawdown(
  tx: Db,
  input: { tripId: string; orgId: string; principalMinor: number; currency: string; tenorDays: number; countryCode: string; actorUserId: string },
): Promise<Drawdown> {
  const line = await tx.creditLine.findUnique({ where: { orgId: input.orgId } });
  if (!line) throw badRequest("No credit line for this agency");
  const feeBps = feeBpsFor(input.tenorDays, feeTable());
  const dd = await tx.drawdown.create({
    data: {
      tripId: input.tripId,
      creditLineId: line.id,
      principalMinor: input.principalMinor,
      feeMinor: financeFee(input.principalMinor, input.tenorDays, feeTable()),
      feeBps,
      currency: input.currency,
      tenorDays: input.tenorDays,
      countryCode: input.countryCode,
    },
  });
  await writeAudit(tx, { actorUserId: input.actorUserId, action: "DRAWDOWN_REQUESTED", entityType: "Drawdown", entityId: dd.id, after: dd });
  return dd;
}

/** Send the loan request to the finance partner (after the accept transaction commits). */
export async function dispatchDrawdown(drawdownId: string): Promise<void> {
  const dd = await db.drawdown.findUnique({ where: { id: drawdownId }, include: { creditLine: { include: { org: true } } } });
  if (!dd || dd.status !== "REQUESTED" || dd.lenderLoanRef) return;
  const adapter = lender();
  const res = await adapter.requestDrawdown({
    drawdownId: dd.id,
    agencyOrgId: dd.creditLine.orgId,
    agencyName: dd.creditLine.org.name,
    principalMinor: dd.principalMinor,
    currency: dd.currency,
    tenorDays: dd.tenorDays,
  });
  const auto = config().DEMO_MODE ? new Date(Date.now() + config().DRAWDOWN_AUTO_APPROVE_MS) : null;
  await db.drawdown.update({ where: { id: dd.id }, data: { lenderLoanRef: res.lenderLoanRef, autoProcessAt: auto } });
  if (res.status === "APPROVED") await approveDrawdown(dd.id, null);
  if (res.status === "REJECTED") await rejectDrawdown(dd.id, null, "Declined by finance partner");
}

async function moveDrawdown(tx: Db, dd: Drawdown, to: DrawdownStatus, actorUserId: string | null, extra: Partial<Drawdown> = {}): Promise<Drawdown> {
  assertDrawdownTransition(dd.status, to);
  const res = await tx.drawdown.updateMany({ where: { id: dd.id, status: dd.status }, data: { status: to, ...extra } });
  if (res.count === 0) throw conflict("This loan was updated by someone else. Refresh and try again.");
  const after = await tx.drawdown.findUniqueOrThrow({ where: { id: dd.id } });
  await writeAudit(tx, { actorUserId, action: `DRAWDOWN_${to}`, entityType: "Drawdown", entityId: dd.id, before: { status: dd.status }, after });
  return after;
}

async function logTripEvent(tx: Db, tripId: string, type: string, note: string, actorUserId: string | null) {
  const { recordTripEvent } = await import("@/modules/trips/service");
  await recordTripEvent(tx, { tripId, type, note, actorUserId });
}

/** Lender approves (auto in demo mode within the limit, or manually in the lender console). */
export async function approveDrawdown(drawdownId: string, actorUserId: string | null): Promise<void> {
  await db.$transaction(async (tx) => {
    const dd = await tx.drawdown.findUnique({ where: { id: drawdownId }, include: { creditLine: true } });
    if (!dd) throw notFound("Loan request not found");
    if (dd.status !== "REQUESTED") return;
    const s = summarizeCredit(
      dd.creditLine.limitMinor,
      (await tx.drawdown.findMany({ where: { creditLineId: dd.creditLineId, id: { not: dd.id } }, select: { status: true, principalMinor: true } })),
    );
    if (dd.principalMinor > s.availableMinor) {
      await moveDrawdown(tx, dd, "REJECTED", actorUserId, { rejectReason: "Exceeds available credit", autoProcessAt: null });
      await logTripEvent(tx, dd.tripId, "FINANCE_REJECTED", "Demo Finance Partner declined: exceeds available credit", actorUserId);
      return;
    }
    await moveDrawdown(tx, dd, "APPROVED", actorUserId, { approvedAt: new Date(), autoProcessAt: null });
    await postTransaction(tx, {
      refType: "Drawdown",
      refId: dd.id,
      currency: dd.currency,
      countryCode: dd.countryCode,
      memo: `Loan ${dd.lenderLoanRef ?? ""} approved: principal + finance fee owed by agency`,
      lines: [
        { account: Accounts.loanReceivable(dd.creditLine.orgId), debitMinor: dd.principalMinor + dd.feeMinor },
        { account: Accounts.driverPayable(dd.tripId), creditMinor: dd.principalMinor },
        { account: Accounts.feeIncome, creditMinor: dd.feeMinor },
      ],
    });
    await logTripEvent(tx, dd.tripId, "FINANCE_APPROVED", `Demo Finance Partner approved loan ${dd.lenderLoanRef ?? ""}`, actorUserId);
  });
}

export async function rejectDrawdown(drawdownId: string, actorUserId: string | null, reason: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const dd = await tx.drawdown.findUnique({ where: { id: drawdownId } });
    if (!dd) throw notFound("Loan request not found");
    await moveDrawdown(tx, dd, "REJECTED", actorUserId, { rejectReason: reason, autoProcessAt: null });
    await logTripEvent(tx, dd.tripId, "FINANCE_REJECTED", `Finance partner declined: ${reason}. The agency must pay the driver directly.`, actorUserId);
  });
}

/** Trip cancelled before pickup: cancel the loan and restore the limit (reversing the ledger if it was approved). */
export async function cancelDrawdownForTrip(tx: Db, tripId: string, actorUserId: string | null): Promise<void> {
  const dd = await tx.drawdown.findUnique({ where: { tripId }, include: { creditLine: true } });
  if (!dd || dd.status === "CANCELLED" || dd.status === "REJECTED") return;
  if (dd.status !== "REQUESTED" && dd.status !== "APPROVED") {
    throw badRequest("The driver has already been paid; this trip can no longer be cancelled. Raise a dispute instead.");
  }
  const wasApproved = dd.status === "APPROVED";
  await moveDrawdown(tx, dd, "CANCELLED", actorUserId, { autoProcessAt: null });
  if (wasApproved) {
    await postTransaction(tx, {
      refType: "Drawdown",
      refId: dd.id,
      currency: dd.currency,
      countryCode: dd.countryCode,
      memo: "Loan cancelled before pickup: reversal",
      lines: [
        { account: Accounts.driverPayable(dd.tripId), debitMinor: dd.principalMinor },
        { account: Accounts.feeIncome, debitMinor: dd.feeMinor },
        { account: Accounts.loanReceivable(dd.creditLine.orgId), creditMinor: dd.principalMinor + dd.feeMinor },
      ],
    });
  }
}

export async function getDrawdownForTrip(tripId: string, tx: Db = db): Promise<Drawdown | null> {
  return tx.drawdown.findUnique({ where: { tripId } });
}

/** Due date = delivery date + tenor. */
export async function setDueDateOnDelivery(tx: Db, tripId: string, deliveredAt: Date): Promise<void> {
  const dd = await tx.drawdown.findUnique({ where: { tripId } });
  if (!dd || dd.dueDate) return;
  await tx.drawdown.update({ where: { id: dd.id }, data: { dueDate: addDays(deliveredAt, dd.tenorDays) } });
}

/** Called by the payments module when the finance partner has paid the driver in full. */
export async function onPayoutPaid(tx: Db, drawdownId: string, stage: PayoutStage, actorUserId: string | null): Promise<void> {
  const dd = await tx.drawdown.findUnique({ where: { id: drawdownId } });
  if (!dd) return;
  if (stage === "FULL" && dd.status === "APPROVED") await moveDrawdown(tx, dd, "DRIVER_PAID", actorUserId);
}

const DUE_SOON_DAYS = 7;

/** Worker step: DRIVER_PAID → DUE when within a week of the due date; DUE → OVERDUE after it. */
export async function refreshDueStatuses(now = new Date()): Promise<void> {
  const soon = addDays(now, DUE_SOON_DAYS);
  const toDue = await db.drawdown.findMany({ where: { status: "DRIVER_PAID", dueDate: { lte: soon } }, take: 50 });
  for (const dd of toDue) await db.$transaction((tx) => moveDrawdown(tx, dd, "DUE", null)).catch(() => undefined);
  const toOverdue = await db.drawdown.findMany({ where: { status: "DUE", dueDate: { lt: now } }, take: 50 });
  for (const dd of toOverdue) await db.$transaction((tx) => moveDrawdown(tx, dd, "OVERDUE", null)).catch(() => undefined);
}

/** Agency repays the finance partner (simulated). Restores the credit limit. */
export async function repay(actor: Actor, drawdownId: string): Promise<Drawdown> {
  return db.$transaction(async (tx) => {
    let dd = await tx.drawdown.findUnique({ where: { id: drawdownId }, include: { creditLine: true } });
    if (!dd) throw notFound("Loan not found");
    if (actor.role !== "ADMIN" && dd.creditLine.orgId !== actor.orgId) throw forbidden();
    if (dd.status === "REPAID") return dd;
    if (!["DRIVER_PAID", "DUE", "OVERDUE"].includes(dd.status)) {
      throw badRequest("This loan can be repaid once the driver has been paid in full.");
    }
    const orgId = dd.creditLine.orgId;
    if (dd.status === "DRIVER_PAID") dd = { ...(await moveDrawdown(tx, dd, "DUE", actor.userId)), creditLine: dd.creditLine };
    const now = new Date();
    const total = dd.principalMinor + dd.feeMinor;
    const reference = fakeRef("DFP-RPY");
    await tx.repayment.create({ data: { drawdownId: dd.id, amountMinor: total, currency: dd.currency, reference, paidAt: now, countryCode: dd.countryCode } });
    const after = await moveDrawdown(tx, dd, "REPAID", actor.userId, { repaidAt: now });
    await postTransaction(tx, {
      refType: "Drawdown",
      refId: dd.id,
      currency: dd.currency,
      countryCode: dd.countryCode,
      memo: `Agency repaid finance partner (${reference})`,
      lines: [
        { account: Accounts.settlement, debitMinor: total },
        { account: Accounts.loanReceivable(orgId), creditMinor: total },
      ],
    });
    await logTripEvent(tx, dd.tripId, "LOAN_REPAID", `Agency repaid ${reference}`, actor.userId);
    return after;
  });
}

export async function setCreditLine(actor: Actor, input: { orgId: string; limitMinor: number; allowedTenors: number[] }): Promise<CreditLine> {
  if (input.allowedTenors.length === 0 || !input.allowedTenors.every(isTenor)) throw badRequest("Choose at least one tenor (30, 45 or 60 days)");
  if (!Number.isInteger(input.limitMinor) || input.limitMinor < 0) throw badRequest("Limit must be a positive amount");
  return db.$transaction(async (tx) => {
    const org = await tx.organization.findUnique({ where: { id: input.orgId } });
    if (!org || org.type !== "AGENCY") throw notFound("Agency not found");
    const before = await tx.creditLine.findUnique({ where: { orgId: org.id } });
    const { COUNTRY_CURRENCY } = await import("@/lib/money");
    const line = await tx.creditLine.upsert({
      where: { orgId: org.id },
      create: {
        orgId: org.id,
        limitMinor: input.limitMinor,
        allowedTenors: input.allowedTenors.sort((a, b) => a - b),
        currency: COUNTRY_CURRENCY[org.countryCode] ?? config().DEFAULT_CURRENCY,
        countryCode: org.countryCode,
      },
      update: { limitMinor: input.limitMinor, allowedTenors: input.allowedTenors.sort((a, b) => a - b) },
    });
    await writeAudit(tx, { actorUserId: actor.userId, action: "CREDIT_LINE_SET", entityType: "CreditLine", entityId: line.id, before, after: line });
    return line;
  });
}

export async function drawdownsForOrg(orgId: string) {
  return db.drawdown.findMany({
    where: { creditLine: { orgId } },
    orderBy: { createdAt: "desc" },
    include: { trip: { include: { load: true } }, repayments: true },
  });
}

export async function listDrawdowns(where: { status?: DrawdownStatus[] } = {}) {
  return db.drawdown.findMany({
    where: where.status ? { status: { in: where.status } } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { creditLine: { include: { org: true } }, trip: { include: { load: true } }, repayments: true },
  });
}

export async function processDueDrawdowns(): Promise<void> {
  const due = await db.drawdown.findMany({ where: { status: "REQUESTED", autoProcessAt: { lte: new Date() } }, take: 20 });
  for (const dd of due) await approveDrawdown(dd.id, null).catch((e) => console.error("[credit] auto-approve failed", e));
  const undispatched = await db.drawdown.findMany({
    where: { status: "REQUESTED", lenderLoanRef: null, createdAt: { lte: new Date(Date.now() - 5000) } },
    take: 20,
  });
  for (const dd of undispatched) await dispatchDrawdown(dd.id).catch((e) => console.error("[credit] dispatch failed", e));
}

export async function portfolio() {
  const all = await db.drawdown.findMany({ select: { status: true, principalMinor: true, feeMinor: true, dueDate: true, currency: true } });
  const now = new Date();
  const weekEnd = addDays(now, 7);
  const sum = (f: (d: (typeof all)[number]) => boolean) => {
    const rows = all.filter(f);
    return { count: rows.length, byCurrency: rows.reduce<Record<string, number>>((acc, d) => ((acc[d.currency] = (acc[d.currency] ?? 0) + d.principalMinor + d.feeMinor), acc), {}) };
  };
  const open = ["APPROVED", "DRIVER_PAID", "DUE", "OVERDUE"];
  return {
    outstanding: sum((d) => open.includes(d.status)),
    dueThisWeek: sum((d) => ["DRIVER_PAID", "DUE"].includes(d.status) && !!d.dueDate && d.dueDate <= weekEnd),
    overdue: sum((d) => d.status === "OVERDUE"),
    repaid: sum((d) => d.status === "REPAID"),
  };
}
