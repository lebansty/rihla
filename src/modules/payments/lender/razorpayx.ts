import { SimulatedLenderAdapter } from "./simulated";
import type { DrawdownRequest, LenderAdapter, PayoutRequest, PayoutResultStatus } from "./types";

export interface RazorpayXConfig {
  baseUrl: string;
  keyId: string;
  keySecret: string;
  accountNumber: string;
}

type Fetch = typeof fetch;

/**
 * RazorpayX **test mode** payouts (no real money). Drawdowns and repayments stay simulated because
 * RazorpayX is a payouts API, not a lending API; only the driver payouts are real test-mode payouts.
 * Test-mode beneficiary: the RazorpayX sandbox VPA `success@razorpay`.
 */
export class RazorpayXTestAdapter implements LenderAdapter {
  readonly name = "Demo Finance Partner (RazorpayX test mode)";
  readonly simulated = false;
  private sim = new SimulatedLenderAdapter();
  private contactCache = new Map<string, string>();
  private fundAccountCache = new Map<string, string>();

  constructor(
    private cfg: RazorpayXConfig,
    private fetchImpl: Fetch = fetch,
  ) {
    if (!cfg.keyId.startsWith("rzp_test_")) {
      throw new Error("RazorpayXTestAdapter only accepts test-mode keys (rzp_test_...)");
    }
  }

  private async call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const auth = Buffer.from(`${this.cfg.keyId}:${this.cfg.keySecret}`).toString("base64");
    const res = await this.fetchImpl(`${this.cfg.baseUrl.replace(/\/$/, "")}${path}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
    if (!res.ok) throw new Error(`RazorpayX ${method} ${path} failed: ${json.error?.description ?? res.status}`);
    return json;
  }

  requestDrawdown(input: DrawdownRequest) {
    return this.sim.requestDrawdown(input);
  }

  getRepaymentStatus(ref: string) {
    return this.sim.getRepaymentStatus(ref);
  }

  private async fundAccountFor(b: PayoutRequest["beneficiary"]): Promise<string> {
    const cached = this.fundAccountCache.get(b.driverId);
    if (cached) return cached;
    let contactId = this.contactCache.get(b.driverId);
    if (!contactId) {
      const contact = await this.call<{ id: string }>("POST", "/contacts", {
        name: b.name.slice(0, 50),
        contact: b.phone.replace(/^\+/, ""),
        type: "vendor",
        reference_id: b.driverId.slice(0, 40),
      });
      contactId = contact.id;
      this.contactCache.set(b.driverId, contactId);
    }
    const fa = await this.call<{ id: string }>("POST", "/fund_accounts", {
      contact_id: contactId,
      account_type: "vpa",
      vpa: { address: "success@razorpay" },
    });
    this.fundAccountCache.set(b.driverId, fa.id);
    return fa.id;
  }

  async sendPayoutInstruction(input: PayoutRequest) {
    if (input.currency !== "INR") {
      return { lenderTxnRef: `UNSUPPORTED-${input.payoutId}`, status: "FAILED" as const, failureReason: "RazorpayX supports INR only" };
    }
    const fundAccountId = await this.fundAccountFor(input.beneficiary);
    const payout = await this.call<{ id: string; status: string; failure_reason?: string | null }>(
      "POST",
      "/payouts",
      {
        account_number: this.cfg.accountNumber,
        fund_account_id: fundAccountId,
        amount: input.amountMinor,
        currency: "INR",
        mode: "UPI",
        purpose: "payout",
        queue_if_low_balance: true,
        reference_id: input.payoutId.slice(0, 40),
        narration: input.narration.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 30),
      },
      { "X-Payout-Idempotency": input.idempotencyKey },
    );
    return { lenderTxnRef: payout.id, status: mapStatus(payout.status), failureReason: payout.failure_reason ?? undefined };
  }

  async getPayoutStatus(ref: string) {
    const p = await this.call<{ status: string; utr?: string | null; failure_reason?: string | null }>("GET", `/payouts/${ref}`);
    return { status: mapStatus(p.status), utr: p.utr ?? undefined, failureReason: p.failure_reason ?? undefined };
  }
}

export function mapStatus(s: string): PayoutResultStatus {
  if (s === "processed") return "PAID";
  if (s === "reversed" || s === "rejected" || s === "cancelled" || s === "failed") return "FAILED";
  return "PROCESSING";
}
