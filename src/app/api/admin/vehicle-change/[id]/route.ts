import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { decideVehicleChange } from "@/modules/fleet/service";

const schema = z.object({ decision: z.enum(["APPROVE", "REJECT"]), reason: z.string().trim().max(300).optional() });

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["ADMIN"]);
  const { id } = await params;
  const { decision, reason } = await parseJson(req, schema);
  const r = await decideVehicleChange(actor, id, decision, reason);
  return ok({ status: r.status });
});
