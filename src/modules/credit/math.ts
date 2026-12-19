import { CREDIT_USING_STATUSES, type DrawdownStatus } from "./drawdownMachine";

export interface CreditSummary {
  limitMinor: number;
  /** Principal of approved, not-yet-repaid loans. */
  usedMinor: number;
  /** Pay Later loads posted or awaiting lender approval; held back so the agency cannot over-book. */
  reservedMinor: number;
  /** limit − used (what the agency sees as available credit). */
  availableMinor: number;
  /** limit − used − reserved (what a new Pay Later booking may use). */
  bookableMinor: number;
  utilisationPct: number;
}

export function summarizeCredit(
  limitMinor: number,
  drawdowns: ReadonlyArray<{ status: DrawdownStatus; principalMinor: number }>,
  pendingPayLaterLoadsMinor = 0,
): CreditSummary {
  let used = 0;
  let requested = 0;
  for (const d of drawdowns) {
    if (CREDIT_USING_STATUSES.includes(d.status)) used += d.principalMinor;
    else if (d.status === "REQUESTED") requested += d.principalMinor;
  }
  const reserved = requested + pendingPayLaterLoadsMinor;
  const available = Math.max(0, limitMinor - used);
  const bookable = Math.max(0, limitMinor - used - reserved);
  return {
    limitMinor,
    usedMinor: used,
    reservedMinor: reserved,
    availableMinor: available,
    bookableMinor: bookable,
    utilisationPct: limitMinor > 0 ? Math.min(100, Math.round((used / limitMinor) * 100)) : 0,
  };
}

export function canBookPayLater(summary: CreditSummary, priceMinor: number): boolean {
  return priceMinor > 0 && priceMinor <= summary.bookableMinor;
}
