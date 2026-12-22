import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { agencyLoadView } from "@/modules/mobile/views";

export const dynamic = "force-dynamic";

/** Mobile app screen data (JSON). */
export const GET = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["AGENCY"]);
  const { id } = await params;
  return ok(await agencyLoadView(actor, id));
});
