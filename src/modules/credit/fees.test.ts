import { describe, expect, it } from "vitest";
import { addDays, buildKeyFacts, feeBpsFor, financeFee } from "./fees";

describe("finance fee", () => {
  it("charges 1.5% / 2.25% / 3% for 30 / 45 / 60 days", () => {
    expect(financeFee(2_800_000, 30)).toBe(42_000); // ₹28,000 → ₹420
    expect(financeFee(2_800_000, 45)).toBe(63_000);
    expect(financeFee(2_800_000, 60)).toBe(84_000);
  });
  it("rounds to the nearest minor unit", () => {
    expect(financeFee(333, 45)).toBe(7); // 7.4925 → 7
    expect(financeFee(1, 60)).toBe(0);
  });
  it("supports a configured fee table", () => {
    expect(feeBpsFor(30, { 30: 200 })).toBe(200);
    expect(financeFee(10_000, 30, { 30: 200 })).toBe(200);
  });
  it("rejects unsupported tenors and bad principals", () => {
    expect(() => financeFee(1000, 90)).toThrow();
    expect(() => financeFee(-1, 30)).toThrow();
    expect(() => financeFee(10.5, 30)).toThrow();
  });
});

describe("key facts", () => {
  it("shows amount, fee, total and due date = delivery + tenor", () => {
    const delivery = new Date("2027-01-01T00:00:00Z");
    const kf = buildKeyFacts({ principalMinor: 2_800_000, tenorDays: 30, expectedDeliveryDate: delivery, lateFeeBpsPerMonth: 200 });
    expect(kf.feeMinor).toBe(42_000);
    expect(kf.totalRepayableMinor).toBe(2_842_000);
    expect(kf.indicativeDueDate.toISOString()).toBe(addDays(delivery, 30).toISOString());
  });
});
