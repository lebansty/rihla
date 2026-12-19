import { describe, expect, it } from "vitest";
import { applyBps, convertForReporting, formatMoney, fromMinor, toMinor } from "./money";

describe("money", () => {
  it("converts major ↔ minor units", () => {
    expect(toMinor(28000, "INR")).toBe(2_800_000);
    expect(toMinor(12.345, "AED")).toBe(1235);
    expect(fromMinor(150, "SAR")).toBe(1.5);
  });
  it("formats INR, AED and SAR", () => {
    expect(formatMoney(2_800_000, "INR")).toMatch(/28,000/);
    expect(formatMoney(150_000, "AED")).toMatch(/AED\s?1,500/);
    expect(formatMoney(150_050, "SAR", { decimals: true })).toMatch(/1,500\.50/);
  });
  it("applies basis points with rounding", () => {
    expect(applyBps(10_000, 150)).toBe(150);
    expect(applyBps(333, 225)).toBe(7);
  });
  it("converts for reporting with a demo FX table", () => {
    expect(convertForReporting(100, "AED", "INR", { AED: 22.7 })).toBe(2270);
    expect(convertForReporting(100, "INR", "INR", {})).toBe(100);
  });
});
