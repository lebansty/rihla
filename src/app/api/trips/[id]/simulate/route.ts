import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { simulateTrip } from "@/modules/tracking/service";

export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER", "ADMIN"]);
  const { id } = await params;
  return ok(await simulateTrip(actor, id));
});
