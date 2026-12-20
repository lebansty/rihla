import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Liveness + version. Public (no site password, see Caddyfile) so CI can confirm a deploy went live. */
export function GET() {
  return NextResponse.json({ ok: true, version: process.env.GIT_SHA ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
