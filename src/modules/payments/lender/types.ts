export interface DrawdownRequest {
  drawdownId: string;
  agencyOrgId: string;
  agencyName: string;
  principalMinor: number;
  currency: string;
  tenorDays: number;
}

export interface PayoutRequest {
  /** Unique per (trip, stage). The lender must treat repeats with the same key as the same payout. */
  idempotencyKey: string;
  payoutId: string;
  amountMinor: number;
  currency: string;
  beneficiary: { driverId: string; name: string; phone: string };
  narration: string;
}

export type LenderStatus = "PROCESSING" | "APPROVED" | "REJECTED";
export type PayoutResultStatus = "PROCESSING" | "PAID" | "FAILED";

export interface LenderAdapter {
  readonly name: string;
  /** Whether results arrive later via the background worker (simulated delay) rather than by polling the lender. */
  readonly simulated: boolean;
  requestDrawdown(input: DrawdownRequest): Promise<{ lenderLoanRef: string; status: LenderStatus }>;
  sendPayoutInstruction(input: PayoutRequest): Promise<{ lenderTxnRef: string; status: PayoutResultStatus; failureReason?: string }>;
  getPayoutStatus(lenderTxnRef: string): Promise<{ status: PayoutResultStatus; utr?: string; failureReason?: string }>;
  getRepaymentStatus(lenderLoanRef: string): Promise<{ status: "OPEN" | "REPAID" }>;
}
