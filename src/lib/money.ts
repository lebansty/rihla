/** Money helpers. Amounts are integers in minor units (paise, fils, halalas). */

export type Currency = "INR" | "AED" | "SAR";

export const CURRENCIES: Record<Currency, { minorPerMajor: number; locale: string; country: string }> = {
  INR: { minorPerMajor: 100, locale: "en-IN", country: "IN" },
  AED: { minorPerMajor: 100, locale: "en-AE", country: "AE" },
  SAR: { minorPerMajor: 100, locale: "en-SA", country: "SA" },
};

export const COUNTRY_CURRENCY: Record<string, Currency> = { IN: "INR", AE: "AED", SA: "SAR" };

export function isCurrency(c: string): c is Currency {
  return c in CURRENCIES;
}

export function toMinor(major: number, currency: Currency): number {
  return Math.round(major * CURRENCIES[currency].minorPerMajor);
}

export function fromMinor(minor: number, currency: Currency): number {
  return minor / CURRENCIES[currency].minorPerMajor;
}

export function formatMoney(
  minor: number,
  currency: string,
  opts: { decimals?: boolean; compact?: boolean } = {},
): string {
  const cur: Currency = isCurrency(currency) ? currency : "INR";
  const major = fromMinor(minor, cur);
  return new Intl.NumberFormat(CURRENCIES[cur].locale, {
    style: "currency",
    currency: cur,
    notation: opts.compact ? "compact" : "standard",
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.compact ? 1 : opts.decimals ? 2 : 0,
  }).format(major);
}

/** Apply basis points (1 bp = 0.01%), rounding half up to the nearest minor unit. */
export function applyBps(minor: number, bps: number): number {
  return Math.round((minor * bps) / 10000);
}

/** Convert an amount to a target currency using a simple demo FX table (dashboards only). */
export function convertForReporting(
  minor: number,
  from: string,
  to: Currency,
  fxToInr: Record<string, number>,
): number {
  if (from === to) return minor;
  const inInr = from === "INR" ? minor : minor * (fxToInr[from] ?? 1);
  return to === "INR" ? Math.round(inInr) : Math.round(inInr / (fxToInr[to] ?? 1));
}
