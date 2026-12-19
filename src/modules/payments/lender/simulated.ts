import { randomInt } from "crypto";
import type { DrawdownRequest, LenderAdapter, PayoutRequest } from "./types";

export function fakeRef(prefix: string): string {
  return `${prefix}-${String(randomInt(100000, 999999))}`;
}

/**
 * "Demo Finance Partner" — a simulated lender. No real money moves.
 * Results are reported as PROCESSING; the background worker completes them after a short delay
 * (or immediately via the lender console's "Pay now" / "Approve" buttons).
 * Idempotency: a repeated payout with the same key returns the same reference.
 */
export class SimulatedLenderAdapter implements LenderAdapter {
  readonly name = "Demo Finance Partner (simulated)";
  readonly simulated = true;
  private refsByKey = new Map<string, string>();

  async requestDrawdown(_input: DrawdownRequest) {
    return { lenderLoanRef: fakeRef("DFP-LN"), status: "PROCESSING" as const };
  }

  async sendPayoutInstruction(input: PayoutRequest) {
    const existing = this.refsByKey.get(input.idempotencyKey);
    if (existing) return { lenderTxnRef: existing, status: "PROCESSING" as const };
    const ref = fakeRef("DFP-UTR");
    this.refsByKey.set(input.idempotencyKey, ref);
    return { lenderTxnRef: ref, status: "PROCESSING" as const };
  }

  async getPayoutStatus(_ref: string) {
    return { status: "PROCESSING" as const };
  }

  async getRepaymentStatus(_ref: string) {
    return { status: "OPEN" as const };
  }
}
