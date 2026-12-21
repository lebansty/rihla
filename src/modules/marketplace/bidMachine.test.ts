import { describe, expect, it } from "vitest";
import { awardRequirement, BID_TRANSITIONS, canMoveBid, type BidStatus } from "./bidMachine";

const ALL = Object.keys(BID_TRANSITIONS) as BidStatus[];

describe("bid state machine", () => {
  it("treats WITHDRAWN, AWARDED and LOST as final", () => {
    for (const end of ["WITHDRAWN", "AWARDED", "LOST"] as const) for (const s of ALL) expect(canMoveBid(end, s), `${end}->${s}`).toBe(false);
  });

  it("lets a pending Tabby award complete or fall back to an active bid", () => {
    expect(canMoveBid("AWARD_PENDING_PAYMENT", "AWARDED")).toBe(true);
    expect(canMoveBid("AWARD_PENDING_PAYMENT", "ACTIVE")).toBe(true);
    expect(canMoveBid("AWARD_PENDING_PAYMENT", "WITHDRAWN")).toBe(false);
  });

  it("needs no new consent at or below the posted price", () => {
    for (const m of ["PAY_LATER", "DIRECT", "TABBY"] as const) {
      expect(awardRequirement(m, 2_500_000, 2_800_000)).toBe("NONE");
      expect(awardRequirement(m, 2_800_000, 2_800_000)).toBe("NONE");
    }
  });

  it("re-confirms payment above the posted price, by payment method", () => {
    expect(awardRequirement("PAY_LATER", 3_000_000, 2_800_000)).toBe("KEY_FACTS_OTP");
    expect(awardRequirement("DIRECT", 3_000_000, 2_800_000)).toBe("TOP_UP");
    expect(awardRequirement("TABBY", 3_000_000, 2_800_000)).toBe("TABBY_CHECKOUT");
  });
});
