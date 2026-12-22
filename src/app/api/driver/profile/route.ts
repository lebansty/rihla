import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { updateDriverProfile } from "@/modules/fleet/service";
import { driverProfileView } from "@/modules/mobile/views";

/** Drivers can only switch availability; vehicle changes go through /api/driver/vehicle-change. */
export const PATCH = route(async (req) => {
  const actor = await requireActor(["DRIVER"]);
  const d = await updateDriverProfile(actor, await req.json());
  return ok({ available: d.available });
});

/** Mobile app: profile, vehicle, change requests and documents. */
export const GET = route(async () => {
  const actor = await requireActor(["DRIVER"]);
  return ok(await driverProfileView(actor));
});
