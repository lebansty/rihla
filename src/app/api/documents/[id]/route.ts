import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { signedUrlFor } from "@/modules/documents/service";

/** Authorize, then redirect to a short-lived signed URL (S3/R2 presigned or local HMAC). ?json=1 returns the URL instead. */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor();
  const { id } = await params;
  const { url, mimeType } = await signedUrlFor(actor, id);
  if (new URL(req.url).searchParams.get("json")) return NextResponse.json({ url, mimeType });
  return NextResponse.redirect(new URL(url, req.url), { status: 302 });
});
