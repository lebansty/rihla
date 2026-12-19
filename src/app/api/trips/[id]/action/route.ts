import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { performTripAction, tripActionSchema } from "@/modules/trips/service";

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER", "AGENCY", "ADMIN"]);
  const { id } = await params;
  const action = await parseJson(req, tripActionSchema);
  const trip = await performTripAction(actor, id, action);
  return ok({ status: trip.status });
});
