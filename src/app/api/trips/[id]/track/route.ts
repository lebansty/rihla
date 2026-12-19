import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { getTrackSnapshot } from "@/modules/tracking/service";

/** Polling fallback for clients where SSE fails. */
export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor();
  const { id } = await params;
  const since = new URL(req.url).searchParams.get("since");
  return ok(await getTrackSnapshot(actor, id, since ? new Date(since) : undefined));
});
