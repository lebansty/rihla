import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { meView } from "@/modules/mobile/views";

export const dynamic = "force-dynamic";

/** Mobile app screen data (JSON). */
export const GET = route(async () => {
  const actor = await requireActor();
  return ok(await meView(actor));
});
