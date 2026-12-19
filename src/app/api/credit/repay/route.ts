import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { repay } from "@/modules/credit/service";

export const POST = route(async (req) => {
  const actor = await requireActor(["AGENCY"]);
  const { drawdownId } = await parseJson(req, z.object({ drawdownId: z.string().min(1) }));
  const dd = await repay(actor, drawdownId);
  return ok({ status: dd.status });
});
