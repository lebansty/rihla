import { fromTabbyAmount, TabbyError, toTabbyAmount, type TabbyClient, type TabbyPayment, type TabbySession, type TabbySessionInput, type TabbyStatus } from "./types";

type Fetch = typeof fetch;

export interface TabbyConfig {
  apiBase: string;
  secretKey: string;
  merchantCode: string;
}

interface RawPayment {
  id: string;
  status: string;
  amount: string;
  currency: string;
  is_test?: boolean;
  order?: { reference_id?: string };
  captures?: { amount: string }[];
  refunds?: { amount: string }[];
}

/**
 * Tabby Payments API (https://docs.tabby.ai). Test mode is decided by the key: only sk_test_ keys are accepted here,
 * so this client can never touch live money.
 */
export class TabbySandboxClient implements TabbyClient {
  readonly mode = "sandbox" as const;

  constructor(
    private cfg: TabbyConfig,
    private fetchImpl: Fetch = fetch,
  ) {
    if (!cfg.secretKey.startsWith("sk_test_")) throw new Error("TABBY_SECRET_KEY must be a test key (sk_test_…) — live keys are not allowed in this demo");
    if (!cfg.merchantCode) throw new Error("TABBY_MERCHANT_CODE is required for Tabby sandbox mode");
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.cfg.apiBase.replace(/\/$/, "")}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.cfg.secretKey}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string; errorType?: string };
    if (!res.ok) throw new TabbyError(`Tabby ${method} ${path} failed (${res.status}): ${json.error ?? json.errorType ?? "error"}`, res.status);
    return json;
  }

  async createSession(input: TabbySessionInput): Promise<TabbySession> {
    const amount = toTabbyAmount(input.amountMinor);
    const res = await this.call<{
      status: string;
      payment?: { id?: string };
      configuration?: {
        available_products?: { installments?: { web_url?: string }[] };
        products?: { installments?: { rejection_reason?: string | null } };
      };
    }>("POST", "/api/v2/checkout", {
      payment: {
        amount,
        currency: input.currency,
        description: input.description,
        buyer: input.buyer,
        shipping_address: input.shippingAddress,
        order: {
          reference_id: input.referenceId,
          items: [{ title: input.item.title, quantity: 1, unit_price: amount, category: input.item.category, reference_id: input.referenceId, is_refundable: true }],
        },
        buyer_history: { registered_since: input.registeredSince.toISOString(), loyalty_level: 0 },
        order_history: [],
      },
      lang: input.lang,
      merchant_code: this.cfg.merchantCode,
      merchant_urls: input.urls,
    });
    const webUrl = res.configuration?.available_products?.installments?.[0]?.web_url ?? null;
    const ok = res.status === "created" && !!webUrl;
    return {
      status: ok ? "created" : "rejected",
      paymentId: res.payment?.id ?? null,
      webUrl: ok ? webUrl : null,
      rejectionReason: ok ? null : (res.configuration?.products?.installments?.rejection_reason ?? "not_available"),
    };
  }

  getPayment(paymentId: string) {
    return this.call<RawPayment>("GET", `/api/v2/payments/${encodeURIComponent(paymentId)}`).then(mapPayment);
  }

  capture(paymentId: string, amountMinor: number, _currency: string, referenceId: string) {
    return this.call<RawPayment>("POST", `/api/v2/payments/${encodeURIComponent(paymentId)}/captures`, { amount: toTabbyAmount(amountMinor), reference_id: referenceId }).then(mapPayment);
  }

  close(paymentId: string) {
    return this.call<RawPayment>("POST", `/api/v2/payments/${encodeURIComponent(paymentId)}/close`).then(mapPayment);
  }

  refund(paymentId: string, amountMinor: number, _currency: string, referenceId: string, reason: string) {
    return this.call<RawPayment>("POST", `/api/v2/payments/${encodeURIComponent(paymentId)}/refunds`, { amount: toTabbyAmount(amountMinor), reference_id: referenceId, reason }).then(mapPayment);
  }
}

export function mapPayment(p: RawPayment): TabbyPayment {
  const status = String(p.status).toUpperCase() as TabbyStatus;
  return {
    id: p.id,
    status: (["CREATED", "AUTHORIZED", "CLOSED", "REJECTED", "EXPIRED"] as const).includes(status) ? status : "CREATED",
    amountMinor: fromTabbyAmount(p.amount),
    currency: p.currency,
    capturedMinor: (p.captures ?? []).reduce((s, c) => s + fromTabbyAmount(c.amount), 0),
    refundedMinor: (p.refunds ?? []).reduce((s, c) => s + fromTabbyAmount(c.amount), 0),
    referenceId: p.order?.reference_id ?? null,
    isTest: p.is_test ?? true,
  };
}
