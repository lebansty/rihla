import { NextResponse } from "next/server";
import { storage, verifyLocalSignature } from "@/lib/storage";
import { sniffMime } from "@/modules/documents/fileType";

/** Serves local-disk uploads, only with a valid short-lived HMAC signature (issued after an authorization check). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key") ?? "";
  const exp = Number(url.searchParams.get("exp"));
  const sig = url.searchParams.get("sig") ?? "";
  if (!key || !verifyLocalSignature(key, exp, sig)) return NextResponse.json({ error: "Link expired or invalid" }, { status: 403 });
  const body = await storage().read(key);
  if (!body) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": sniffMime(body) ?? "application/octet-stream",
      "Cache-Control": "private, max-age=60",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
