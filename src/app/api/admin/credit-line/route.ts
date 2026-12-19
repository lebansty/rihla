import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { setCreditLine } from "@/modules/credit/service";

const schema = z.object({ orgId: z.string().min(1), limit: z.number().nonnegative().max(1e9), allowedTenors: z.array(z.number().int()) });

export const POST = route(async (req) => {
  const actor = await requireActor(["ADMIN"]);
  const i = await parseJson(req, schema);
  const line = await setCreditLine(actor, { orgId: i.orgId, limitMinor: Math.round(i.limit * 100), allowedTenors: i.allowedTenors });
  return ok({ id: line.id });
});
