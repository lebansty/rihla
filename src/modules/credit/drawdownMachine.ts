import { InvalidTransitionError } from "@/modules/trips/stateMachine";

export type DrawdownStatus =
  | "REQUESTED"
  | "APPROVED"
  | "DRIVER_PAID"
  | "DUE"
  | "REPAID"
  | "OVERDUE"
  | "CANCELLED"
  | "REJECTED";

/**
 * Pay Later loan lifecycle. The finance partner pays the driver 100% in one payout once delivery is
 * confirmed (APPROVED → DRIVER_PAID). CANCELLED is only possible before that payout.
 */
export const DRAWDOWN_TRANSITIONS: Record<DrawdownStatus, readonly DrawdownStatus[]> = {
  REQUESTED: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["DRIVER_PAID", "CANCELLED"],
  DRIVER_PAID: ["DUE"],
  DUE: ["REPAID", "OVERDUE"],
  OVERDUE: ["REPAID"],
  REPAID: [],
  CANCELLED: [],
  REJECTED: [],
};

export function canTransitionDrawdown(from: DrawdownStatus, to: DrawdownStatus): boolean {
  return DRAWDOWN_TRANSITIONS[from].includes(to);
}

export function assertDrawdownTransition(from: DrawdownStatus, to: DrawdownStatus): void {
  if (!canTransitionDrawdown(from, to)) throw new InvalidTransitionError("Loan", from, to);
}

/** Statuses in which the principal counts against the agency's credit limit. */
export const CREDIT_USING_STATUSES: DrawdownStatus[] = ["APPROVED", "DRIVER_PAID", "DUE", "OVERDUE"];

/** The agency-facing label for the Pay Later screen. */
export function repaymentLabel(status: DrawdownStatus): "Processing" | "Active" | "Upcoming" | "Due" | "Repaid" | "Overdue" | "Cancelled" | "Rejected" {
  switch (status) {
    case "REQUESTED":
      return "Processing";
    case "APPROVED":
      return "Active";
    case "DRIVER_PAID":
      return "Upcoming";
    case "DUE":
      return "Due";
    case "REPAID":
      return "Repaid";
    case "OVERDUE":
      return "Overdue";
    case "CANCELLED":
      return "Cancelled";
    case "REJECTED":
      return "Rejected";
  }
}
