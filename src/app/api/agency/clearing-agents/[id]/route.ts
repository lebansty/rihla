import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { removeClearingAgent } from "@/modules/identity/service";

export const DELETE = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["AGENCY"]);
  const { id } = await params;
  await removeClearingAgent(actor, id);
  return ok({ removed: true });
});
