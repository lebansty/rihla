import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { updateDriverProfile } from "@/modules/fleet/service";

export const PATCH = route(async (req) => {
  const actor = await requireActor(["DRIVER"]);
  const d = await updateDriverProfile(actor, await req.json());
  return ok({ truckType: d.truckType, capacityTonnes: d.capacityTonnes, available: d.available });
});
