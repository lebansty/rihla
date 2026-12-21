import { describe, expect, it, vi } from "vitest";
import { TabbySandboxClient } from "./sandbox";
import { fromTabbyAmount, toTabbyAmount } from "./types";

const cfg = { apiBase: "https://api.tabby.ai/", secretKey: "sk_test_abc", merchantCode: "RIHLA_AE" };
const input = {
  amountMinor: 150000,
  currency: "AED" as const,
  lang: "en" as const,
  buyer: { name: "Omar Demo", email: "otp.success@tabby.ai", phone: "+971500000001" },
  shippingAddress: { city: "Abu Dhabi", address: "Mussafah", zip: "00000" },
  referenceId: "col_1",
  description: "Rihla freight",
  item: { title: "Freight: Jebel Ali → Mussafah", category: "Freight & logistics" },
  registeredSince: new Date("2026-01-01T00:00:00Z"),
  urls: { success: "https://x/s", cancel: "https://x/c", failure: "https://x/f" },
};

function fakeFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

describe("Tabby sandbox client", () => {
  it("refuses live keys", () => {
    expect(() => new TabbySandboxClient({ ...cfg, secretKey: "sk_live_x" })).toThrow(/test key/);
    expect(() => new TabbySandboxClient({ ...cfg, merchantCode: "" })).toThrow(/MERCHANT_CODE/);
  });

  it("converts amounts to Tabby's 2-decimal strings", () => {
    expect(toTabbyAmount(150000)).toBe("1500.00");
    expect(toTabbyAmount(12345)).toBe("123.45");
    expect(fromTabbyAmount("123.45")).toBe(12345);
  });

  it("creates a checkout session with the documented body and Bearer auth", async () => {
    const f = fakeFetch({ status: "created", payment: { id: "pay_1" }, configuration: { available_products: { installments: [{ web_url: "https://checkout.tabby.ai/x" }] } } });
    const c = new TabbySandboxClient(cfg, f as unknown as typeof fetch);
    const s = await c.createSession(input);
    expect(s).toEqual({ status: "created", paymentId: "pay_1", webUrl: "https://checkout.tabby.ai/x", rejectionReason: null });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.tabby.ai/api/v2/checkout");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk_test_abc");
    const body = JSON.parse(init.body as string);
    expect(body.merchant_code).toBe("RIHLA_AE");
    expect(body.lang).toBe("en");
    expect(body.merchant_urls).toEqual(input.urls);
    expect(body.payment.amount).toBe("1500.00");
    expect(body.payment.currency).toBe("AED");
    expect(body.payment.buyer.email).toBe("otp.success@tabby.ai");
    expect(body.payment.order.reference_id).toBe("col_1");
    expect(body.payment.order.items[0]).toMatchObject({ quantity: 1, unit_price: "1500.00" });
    expect(body.payment.buyer_history.registered_since).toBe("2026-01-01T00:00:00.000Z");
  });

  it("surfaces Tabby's pre-scoring rejection reason", async () => {
    const f = fakeFetch({ status: "rejected", configuration: { products: { installments: { rejection_reason: "order_amount_too_high" } } } });
    const s = await new TabbySandboxClient(cfg, f as unknown as typeof fetch).createSession(input);
    expect(s.status).toBe("rejected");
    expect(s.webUrl).toBeNull();
    expect(s.rejectionReason).toBe("order_amount_too_high");
  });

  it("captures with an idempotent reference_id and maps the payment", async () => {
    const f = fakeFetch({ id: "pay_1", status: "CLOSED", amount: "1500.00", currency: "AED", is_test: true, order: { reference_id: "col_1" }, captures: [{ amount: "1200.00" }], refunds: [] });
    const p = await new TabbySandboxClient(cfg, f as unknown as typeof fetch).capture("pay_1", 120000, "AED", "collection:col_1:capture");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.tabby.ai/api/v2/payments/pay_1/captures");
    expect(JSON.parse(init.body as string)).toEqual({ amount: "1200.00", reference_id: "collection:col_1:capture" });
    expect(p).toMatchObject({ status: "CLOSED", amountMinor: 150000, capturedMinor: 120000, refundedMinor: 0, referenceId: "col_1" });
  });

  it("closes without a body and throws a status-carrying error on failure", async () => {
    const ok = fakeFetch({ id: "pay_1", status: "CLOSED", amount: "10.00", currency: "AED" });
    await new TabbySandboxClient(cfg, ok as unknown as typeof fetch).close("pay_1");
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.tabby.ai/api/v2/payments/pay_1/close");
    expect(init.body).toBeUndefined();

    const bad = fakeFetch({ error: "can not refund payment that has no captures and not closed" }, 400);
    await expect(new TabbySandboxClient(cfg, bad as unknown as typeof fetch).refund("pay_1", 100, "AED", "r", "x")).rejects.toMatchObject({ status: 400 });
  });
});
