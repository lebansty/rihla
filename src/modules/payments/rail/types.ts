/** Rihla's own payout account: pays drivers from the money Rihla collected. */
export interface PayoutRequest {
  /** Unique per (trip, stage). The rail must treat repeats with the same key as the same payout. */
  idempotencyKey: string;
  payoutId: string;
  amountMinor: number;
  currency: string;
  beneficiary: { driverId: string; name: string; phone: string };
  narration: string;
}

export type PayoutResultStatus = "PROCESSING" | "PAID" | "FAILED";

export interface PayoutRail {
  readonly name: string;
  /** Whether results arrive later via the background worker (simulated delay) rather than by polling the provider. */
  readonly simulated: boolean;
  sendPayoutInstruction(input: PayoutRequest): Promise<{ lenderTxnRef: string; status: PayoutResultStatus; failureReason?: string }>;
  getPayoutStatus(ref: string): Promise<{ status: PayoutResultStatus; utr?: string; failureReason?: string }>;
}
