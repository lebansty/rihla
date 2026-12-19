import { describe, expect, it } from "vitest";
import { assertDrawdownTransition, canTransitionDrawdown, CREDIT_USING_STATUSES, repaymentLabel } from "./drawdownMachine";

describe("Pay Later loan state machine", () => {
  it("follows REQUESTED → APPROVED → DRIVER_PAID → DUE → REPAID", () => {
    expect(canTransitionDrawdown("REQUESTED", "APPROVED")).toBe(true);
    expect(canTransitionDrawdown("APPROVED", "DRIVER_PAID")).toBe(true);
    expect(canTransitionDrawdown("DRIVER_PAID", "DUE")).toBe(true);
    expect(canTransitionDrawdown("DUE", "REPAID")).toBe(true);
  });
  it("can go overdue and still be repaid", () => {
    expect(canTransitionDrawdown("DUE", "OVERDUE")).toBe(true);
    expect(canTransitionDrawdown("OVERDUE", "REPAID")).toBe(true);
  });
  it("can be cancelled only before the driver is paid", () => {
    expect(canTransitionDrawdown("REQUESTED", "CANCELLED")).toBe(true);
    expect(canTransitionDrawdown("APPROVED", "CANCELLED")).toBe(true);
    expect(canTransitionDrawdown("DRIVER_PAID", "CANCELLED")).toBe(false);
  });
  it("rejects skipping the driver payout", () => {
    expect(() => assertDrawdownTransition("APPROVED", "REPAID")).toThrow();
    expect(() => assertDrawdownTransition("REPAID", "DUE")).toThrow();
  });
  it("counts only approved, unpaid loans against the limit", () => {
    expect(CREDIT_USING_STATUSES).toEqual(["APPROVED", "DRIVER_PAID", "DUE", "OVERDUE"]);
  });
  it("maps to agency-facing labels", () => {
    expect(repaymentLabel("DRIVER_PAID")).toBe("Upcoming");
    expect(repaymentLabel("DUE")).toBe("Due");
    expect(repaymentLabel("OVERDUE")).toBe("Overdue");
    expect(repaymentLabel("REPAID")).toBe("Repaid");
  });
});
