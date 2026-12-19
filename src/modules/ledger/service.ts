import "server-only";
import { randomUUID } from "crypto";
import type { LedgerEntry } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { assertBalanced, type LedgerLine } from "./balance";

/**
 * Accounts (memo ledger mirroring the finance partner's books; Rihla never holds funds):
 *  LOAN_RECEIVABLE:<orgId>   what the agency owes the finance partner
 *  DRIVER_PAYABLE:<tripId>   what the finance partner owes the driver for a trip
 *  PARTNER_SETTLEMENT        finance partner cash movements (payouts out, repayments in)
 *  PARTNER_FEE_INCOME        finance fees earned by the finance partner
 */
export const Accounts = {
  loanReceivable: (orgId: string) => `LOAN_RECEIVABLE:${orgId}`,
  driverPayable: (tripId: string) => `DRIVER_PAYABLE:${tripId}`,
  settlement: "PARTNER_SETTLEMENT",
  feeIncome: "PARTNER_FEE_INCOME",
};

export async function postTransaction(
  tx: Db,
  input: { refType: string; refId: string; currency: string; countryCode: string; memo: string; lines: LedgerLine[] },
): Promise<string> {
  assertBalanced(input.lines);
  const txnId = randomUUID();
  await tx.ledgerEntry.createMany({
    data: input.lines.map((l) => ({
      txnId,
      account: l.account,
      debitMinor: l.debitMinor ?? 0,
      creditMinor: l.creditMinor ?? 0,
      currency: input.currency,
      refType: input.refType,
      refId: input.refId,
      memo: input.memo,
      countryCode: input.countryCode,
    })),
  });
  return txnId;
}

export async function entriesForRefs(refs: { refType: string; refId: string }[]): Promise<LedgerEntry[]> {
  if (refs.length === 0) return [];
  return db.ledgerEntry.findMany({
    where: { OR: refs.map((r) => ({ refType: r.refType, refId: r.refId })) },
    orderBy: [{ createdAt: "asc" }, { creditMinor: "asc" }],
  });
}

export async function recentEntries(take = 200): Promise<LedgerEntry[]> {
  return db.ledgerEntry.findMany({ orderBy: { createdAt: "desc" }, take });
}
