import { describe, expect, it } from "vitest";
import { canBookPayLater, summarizeCredit } from "./math";

describe("credit limit maths", () => {
  const limit = 100_000_00;
  it("uses approved, unrepaid principal only", () => {
    const s = summarizeCredit(limit, [
      { status: "APPROVED", principalMinor: 10_000_00 },
      { status: "DRIVER_PAID", principalMinor: 10_000_00 },
      { status: "DUE", principalMinor: 2_000_00 },
      { status: "OVERDUE", principalMinor: 3_000_00 },
      { status: "REPAID", principalMinor: 50_000_00 },
      { status: "CANCELLED", principalMinor: 50_000_00 },
      { status: "REJECTED", principalMinor: 50_000_00 },
    ]);
    expect(s.usedMinor).toBe(25_000_00);
    expect(s.availableMinor).toBe(75_000_00);
    expect(s.utilisationPct).toBe(25);
  });
  it("reserves requested loans and open Pay Later loads for new bookings", () => {
    const s = summarizeCredit(limit, [{ status: "REQUESTED", principalMinor: 20_000_00 }], 30_000_00);
    expect(s.availableMinor).toBe(limit);
    expect(s.reservedMinor).toBe(50_000_00);
    expect(s.bookableMinor).toBe(50_000_00);
    expect(canBookPayLater(s, 50_000_00)).toBe(true);
    expect(canBookPayLater(s, 50_000_01)).toBe(false);
  });
  it("repaying restores availability", () => {
    const before = summarizeCredit(limit, [{ status: "DUE", principalMinor: 40_000_00 }]);
    const after = summarizeCredit(limit, [{ status: "REPAID", principalMinor: 40_000_00 }]);
    expect(after.availableMinor - before.availableMinor).toBe(40_000_00);
  });
  it("never goes negative", () => {
    const s = summarizeCredit(1000, [{ status: "APPROVED", principalMinor: 5000 }], 500);
    expect(s.availableMinor).toBe(0);
    expect(s.bookableMinor).toBe(0);
    expect(canBookPayLater(s, 1)).toBe(false);
  });
});
