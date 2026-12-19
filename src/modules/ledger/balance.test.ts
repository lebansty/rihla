import { describe, expect, it } from "vitest";
import { assertBalanced } from "./balance";

describe("double-entry ledger", () => {
  it("accepts balanced transactions", () => {
    expect(() => assertBalanced([{ account: "A", debitMinor: 100 }, { account: "B", creditMinor: 60 }, { account: "C", creditMinor: 40 }])).not.toThrow();
  });
  it("rejects unbalanced, one-sided, negative or fractional lines", () => {
    expect(() => assertBalanced([{ account: "A", debitMinor: 100 }, { account: "B", creditMinor: 99 }])).toThrow(/Unbalanced/);
    expect(() => assertBalanced([{ account: "A", debitMinor: 100 }])).toThrow();
    expect(() => assertBalanced([{ account: "A", debitMinor: 100, creditMinor: 100 }, { account: "B" }])).toThrow();
    expect(() => assertBalanced([{ account: "A", debitMinor: -5 }, { account: "B", creditMinor: -5 }])).toThrow();
    expect(() => assertBalanced([{ account: "A", debitMinor: 1.5 }, { account: "B", creditMinor: 1.5 }])).toThrow();
  });
});
