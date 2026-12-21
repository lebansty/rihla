import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { postLoad } from "@/modules/marketplace/service";

export const POST = route(async (req) => {
  const actor = await requireActor(["AGENCY"]);
  const res = await postLoad(actor, await req.json());
  return ok(
    { loadId: res.loadId, redirect: res.redirect ?? `/agency/loads/${res.loadId}`, tabbyRejection: res.tabbyRejection },
    201,
  );
});
