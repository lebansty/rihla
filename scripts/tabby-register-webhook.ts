/**
 * Register Rihla's Tabby webhook (sandbox / live) once you have Tabby keys.
 *
 *   npx tsx scripts/tabby-register-webhook.ts https://demo.rihlatrans.tech/api/payments/tabby/webhook
 *
 * Reads TABBY_SECRET_KEY, TABBY_MERCHANT_CODE, TABBY_WEBHOOK_SECRET and TABBY_API_BASE from the environment
 * (or .env). Tabby sends the webhook secret back in the X-Auth-Key header; the app compares it in constant time.
 * Never prints the secrets.
 */
import "dotenv/config";

async function main() {
  const url = process.argv[2];
  const base = (process.env.TABBY_API_BASE || "https://api.tabby.ai").replace(/\/$/, "");
  const key = process.env.TABBY_SECRET_KEY;
  const merchant = process.env.TABBY_MERCHANT_CODE;
  const secret = process.env.TABBY_WEBHOOK_SECRET;
  if (!url || !/^https:\/\//.test(url)) throw new Error("Pass the public https URL of /api/payments/tabby/webhook");
  if (!key || !merchant || !secret) throw new Error("Set TABBY_SECRET_KEY, TABBY_MERCHANT_CODE and TABBY_WEBHOOK_SECRET first");
  const headers = { Authorization: `Bearer ${key}`, "X-Merchant-Code": merchant, "Content-Type": "application/json" };

  const existing = await fetch(`${base}/api/v1/webhooks`, { headers });
  if (existing.ok) {
    const list = (await existing.json()) as { id: string; url: string }[];
    const same = Array.isArray(list) ? list.find((w) => w.url === url) : undefined;
    if (same) {
      console.log(`Webhook already registered (id ${same.id}) for ${url}`);
      return;
    }
  }
  const res = await fetch(`${base}/api/v1/webhooks`, { method: "POST", headers, body: JSON.stringify({ url, header: { title: "X-Auth-Key", value: secret } }) });
  const body = await res.text();
  if (!res.ok) throw new Error(`Tabby answered ${res.status}: ${body.slice(0, 300)}`);
  const parsed = JSON.parse(body) as { id?: string; is_test?: boolean };
  console.log(`Registered webhook ${parsed.id ?? "?"} (${parsed.is_test ? "test" : "live"}) → ${url}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
