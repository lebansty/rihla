import { fakeRef } from "../lender/simulated";
import type { PayoutRail, PayoutRequest } from "./types";

/**
 * Rihla's payout account, simulated. No real money moves. Payouts report PROCESSING; the worker completes them after
 * PAYOUT_AUTO_COMPLETE_MS. A repeated payout with the same idempotency key returns the same reference.
 */
export class SimulatedPayoutRail implements PayoutRail {
  readonly name = "Rihla payouts (simulated)";
  readonly simulated = true;
  private refsByKey = new Map<string, string>();

  async sendPayoutInstruction(input: PayoutRequest) {
    const existing = this.refsByKey.get(input.idempotencyKey);
    if (existing) return { lenderTxnRef: existing, status: "PROCESSING" as const };
    const ref = fakeRef("RIH-UTR");
    this.refsByKey.set(input.idempotencyKey, ref);
    return { lenderTxnRef: ref, status: "PROCESSING" as const };
  }

  async getPayoutStatus(_ref: string) {
    return { status: "PROCESSING" as const };
  }
}
