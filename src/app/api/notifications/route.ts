import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { activityView } from "@/modules/mobile/views";

export const dynamic = "force-dynamic";

/** Mobile app screen data (JSON). */
export const GET = route(async () => {
  const actor = await requireActor(["AGENCY", "DRIVER"]);
  return ok(await activityView(actor));
});
