import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { postLoad } from "@/modules/marketplace/service";

export const POST = route(async (req) => {
  const actor = await requireActor(["AGENCY"]);
  const { load } = await postLoad(actor, await req.json());
  return ok({ loadId: load.id, redirect: `/agency/loads/${load.id}` }, 201);
});
