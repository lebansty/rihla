/** Driver bids on a posted load. Pure, unit-tested. */
export type BidStatus = "ACTIVE" | "WITHDRAWN" | "AWARD_PENDING_PAYMENT" | "AWARDED" | "LOST";

export const BID_TRANSITIONS: Record<BidStatus, readonly BidStatus[]> = {
  ACTIVE: ["WITHDRAWN", "AWARD_PENDING_PAYMENT", "AWARDED", "LOST"],
  // Above-price award with Tabby: waiting for the new checkout. Back to ACTIVE if the agency abandons it.
  AWARD_PENDING_PAYMENT: ["AWARDED", "ACTIVE", "LOST"],
  WITHDRAWN: [],
  AWARDED: [],
  LOST: [],
};

export function canMoveBid(from: BidStatus, to: BidStatus): boolean {
  return BID_TRANSITIONS[from].includes(to);
}

export const LIVE_BID_STATUSES: BidStatus[] = ["ACTIVE", "AWARD_PENDING_PAYMENT"];

/** What awarding a bid requires from the agency. Above the posted price, the payment must be re-confirmed. */
export function awardRequirement(method: "PAY_LATER" | "DIRECT" | "TABBY", bidMinor: number, postedMinor: number): "NONE" | "KEY_FACTS_OTP" | "TOP_UP" | "TABBY_CHECKOUT" {
  if (bidMinor <= postedMinor) return "NONE";
  return method === "PAY_LATER" ? "KEY_FACTS_OTP" : method === "DIRECT" ? "TOP_UP" : "TABBY_CHECKOUT";
}
