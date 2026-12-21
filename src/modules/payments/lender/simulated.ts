import { randomInt } from "crypto";
import type { DisbursementRequest, DrawdownRequest, LenderAdapter } from "./types";

export function fakeRef(prefix: string): string {
  return `${prefix}-${String(randomInt(100000, 999999))}`;
}

/**
 * "Demo Finance Partner" — a simulated lender. No real money moves.
 * Results are reported as PROCESSING; the background worker completes them after a short delay
 * (or immediately via the lender console's "Approve" / "Disburse now" buttons).
 * Idempotency: a repeated disbursement for the same collection returns the same reference.
 */
export class SimulatedLenderAdapter implements LenderAdapter {
  readonly name = "Demo Finance Partner (simulated)";
  readonly simulated = true;
  private refsByKey = new Map<string, string>();

  async requestDrawdown(_input: DrawdownRequest) {
    return { lenderLoanRef: fakeRef("DFP-LN"), status: "PROCESSING" as const };
  }

  async requestDisbursement(input: DisbursementRequest) {
    const existing = this.refsByKey.get(input.collectionId);
    if (existing) return { ref: existing, status: "PROCESSING" as const };
    const ref = fakeRef("DFP-DSB");
    this.refsByKey.set(input.collectionId, ref);
    return { ref, status: "PROCESSING" as const };
  }

  async getRepaymentStatus(_ref: string) {
    return { status: "OPEN" as const };
  }
}
