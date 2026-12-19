import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { decideVerification } from "@/modules/admin/service";

export const POST = route(async (req) => {
  const actor = await requireActor(["ADMIN"]);
  await decideVerification(actor, await req.json());
  return ok({ done: true });
});
