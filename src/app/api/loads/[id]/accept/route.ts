import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { acceptLoad } from "@/modules/marketplace/service";

export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER"]);
  const { id } = await params;
  const trip = await acceptLoad(actor, id);
  return ok({ tripId: trip.id, redirect: `/driver/trips/${trip.id}` });
});
