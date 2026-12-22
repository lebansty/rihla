import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { payLaterView } from "@/modules/mobile/views";

export const dynamic = "force-dynamic";

/** Mobile app screen data (JSON). */
export const GET = route(async () => {
  const actor = await requireActor(["AGENCY"]);
  return ok(await payLaterView(actor));
});
