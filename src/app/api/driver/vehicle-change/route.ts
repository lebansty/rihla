import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { requestVehicleChange } from "@/modules/fleet/service";

/** Driver asks to change their vehicle (multipart: vehicleType, vehicleNumber, rc file). Admin approves it. */
export const POST = route(async (req) => {
  const actor = await requireActor(["DRIVER"]);
  const r = await requestVehicleChange(actor, await req.formData());
  return ok({ requestId: r.id, status: r.status }, 201);
});
