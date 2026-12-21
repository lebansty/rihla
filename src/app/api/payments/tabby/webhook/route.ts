import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { handleTabbyWebhook } from "@/modules/payments/collections";

/** Tabby payment webhook (registered with an X-Auth-Key header). Public: it must bypass the site password in Caddy. */
export const POST = route(async (req) => {
  const body = await req.json().catch(() => null);
  const status = await handleTabbyWebhook(req.headers.get("x-auth-key"), body);
  return NextResponse.json({ ok: status === 200 }, { status });
});
