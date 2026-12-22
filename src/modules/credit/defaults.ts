import type { Currency } from "@/lib/money";

/**
 * The Pay Later credit an agency gets automatically when Rihla approves it. The admin can change it later
 * (admin → Credit). Amounts in minor units. Keep in step with the backfill migration 20261222160000_default_credit_lines.
 */
export const DEFAULT_CREDIT: Record<string, { limitMinor: number; currency: Currency }> = {
  IN: { limitMinor: 10_00_000_00, currency: "INR" }, // ₹10,00,000
  AE: { limitMinor: 50_000_00, currency: "AED" }, // AED 50,000
  SA: { limitMinor: 50_000_00, currency: "SAR" }, // SAR 50,000
};
export const DEFAULT_TENORS = [30, 45, 60];

export function defaultCreditFor(countryCode: string): { limitMinor: number; currency: Currency; allowedTenors: number[] } {
  return { ...(DEFAULT_CREDIT[countryCode] ?? DEFAULT_CREDIT.IN), allowedTenors: DEFAULT_TENORS };
}
