import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { updateDriverProfile } from "@/modules/fleet/service";

/** Drivers can only switch availability; vehicle changes go through /api/driver/vehicle-change. */
export const PATCH = route(async (req) => {
  const actor = await requireActor(["DRIVER"]);
  const d = await updateDriverProfile(actor, await req.json());
  return ok({ available: d.available });
});
