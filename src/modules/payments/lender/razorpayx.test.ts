import { describe, expect, it, vi } from "vitest";
import { mapStatus, RazorpayXTestAdapter } from "./razorpayx";

const cfg = { baseUrl: "https://api.razorpay.test/v1", keyId: "rzp_test_abc", keySecret: "secret", accountNumber: "2323230000000000" };

function mockFetch() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const path = String(url).replace(cfg.baseUrl, "");
    const body = path === "/contacts" ? { id: "cont_1" } : path === "/fund_accounts" ? { id: "fa_1" } : path === "/payouts" ? { id: "pout_1", status: "processing" } : { status: "processed", utr: "UTR123" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe("RazorpayXTestAdapter", () => {
  it("refuses live keys", () => {
    expect(() => new RazorpayXTestAdapter({ ...cfg, keyId: "rzp_live_abc" })).toThrow(/test-mode/);
  });

  it("creates a test-mode payout with our idempotency key and basic auth", async () => {
    const { fn, calls } = mockFetch();
    const a = new RazorpayXTestAdapter(cfg, fn);
    const res = await a.sendPayoutInstruction({ idempotencyKey: "trip:t1:full", payoutId: "p1", amountMinor: 2800000, currency: "INR", beneficiary: { driverId: "d1", name: "Arjun Rao (Demo)", phone: "+919000000002" }, narration: "Rihla freight trip" });
    expect(res).toEqual({ lenderTxnRef: "pout_1", status: "PROCESSING", failureReason: undefined });
    const payout = calls.find((c) => c.url.endsWith("/payouts"))!;
    const headers = payout.init.headers as Record<string, string>;
    expect(headers["X-Payout-Idempotency"]).toBe("trip:t1:full");
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("rzp_test_abc:secret").toString("base64")}`);
    const body = JSON.parse(String(payout.init.body));
    expect(body).toMatchObject({ amount: 2800000, currency: "INR", mode: "UPI", fund_account_id: "fa_1", account_number: cfg.accountNumber });
  });

  it("reuses the contact and fund account for the same driver", async () => {
    const { fn, calls } = mockFetch();
    const a = new RazorpayXTestAdapter(cfg, fn);
    const req = { idempotencyKey: "k", payoutId: "p", amountMinor: 100, currency: "INR", beneficiary: { driverId: "d1", name: "X", phone: "+919000000002" }, narration: "n" };
    await a.sendPayoutInstruction(req);
    await a.sendPayoutInstruction({ ...req, idempotencyKey: "k2" });
    expect(calls.filter((c) => c.url.endsWith("/contacts"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith("/payouts"))).toHaveLength(2);
  });

  it("fails non-INR payouts without calling the API", async () => {
    const { fn, calls } = mockFetch();
    const res = await new RazorpayXTestAdapter(cfg, fn).sendPayoutInstruction({ idempotencyKey: "k", payoutId: "p", amountMinor: 100, currency: "AED", beneficiary: { driverId: "d", name: "x", phone: "+971500000002" }, narration: "n" });
    expect(res.status).toBe("FAILED");
    expect(calls).toHaveLength(0);
  });

  it("maps RazorpayX statuses", async () => {
    expect(mapStatus("processed")).toBe("PAID");
    expect(mapStatus("reversed")).toBe("FAILED");
    expect(mapStatus("queued")).toBe("PROCESSING");
    const { fn } = mockFetch();
    expect(await new RazorpayXTestAdapter(cfg, fn).getPayoutStatus("pout_1")).toEqual({ status: "PAID", utr: "UTR123", failureReason: undefined });
  });
});
