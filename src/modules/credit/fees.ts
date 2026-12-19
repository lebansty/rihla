import { applyBps } from "@/lib/money";

export const TENORS = [30, 45, 60] as const;
export type Tenor = (typeof TENORS)[number];

/** Demo fee table in basis points (1.5% / 2.25% / 3%). Overridden by env in the service layer. */
export const DEFAULT_FEE_BPS: Record<number, number> = { 30: 150, 45: 225, 60: 300 };

export function isTenor(n: number): n is Tenor {
  return (TENORS as readonly number[]).includes(n);
}

export function feeBpsFor(tenorDays: number, table: Record<number, number> = DEFAULT_FEE_BPS): number {
  const bps = table[tenorDays];
  if (bps === undefined) throw new Error(`Unsupported tenor: ${tenorDays} days`);
  return bps;
}

export function financeFee(principalMinor: number, tenorDays: number, table: Record<number, number> = DEFAULT_FEE_BPS): number {
  if (!Number.isInteger(principalMinor) || principalMinor < 0) throw new Error("Principal must be a non-negative integer");
  return applyBps(principalMinor, feeBpsFor(tenorDays, table));
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
}

export interface KeyFacts {
  principalMinor: number;
  feeMinor: number;
  feeBps: number;
  totalRepayableMinor: number;
  tenorDays: number;
  /** Indicative: the actual due date is the delivery date + tenor. */
  indicativeDueDate: Date;
  lateFeeBpsPerMonth: number;
}

export function buildKeyFacts(input: {
  principalMinor: number;
  tenorDays: number;
  expectedDeliveryDate: Date;
  lateFeeBpsPerMonth: number;
  table?: Record<number, number>;
}): KeyFacts {
  const feeBps = feeBpsFor(input.tenorDays, input.table);
  const feeMinor = financeFee(input.principalMinor, input.tenorDays, input.table);
  return {
    principalMinor: input.principalMinor,
    feeMinor,
    feeBps,
    totalRepayableMinor: input.principalMinor + feeMinor,
    tenorDays: input.tenorDays,
    indicativeDueDate: addDays(input.expectedDeliveryDate, input.tenorDays),
    lateFeeBpsPerMonth: input.lateFeeBpsPerMonth,
  };
}
