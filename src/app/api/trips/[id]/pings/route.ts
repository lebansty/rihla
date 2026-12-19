import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { addPings } from "@/modules/tracking/service";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER"]);
  const { id } = await params;
  return ok(await addPings(actor, id, await req.json()));
});
