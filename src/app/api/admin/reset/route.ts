import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { resetDemo } from "@/modules/admin/service";

export const POST = route(async () => {
  const actor = await requireActor(["ADMIN"]);
  return ok(await resetDemo(actor));
});
