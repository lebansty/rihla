import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { approveDrawdown, rejectDrawdown } from "@/modules/credit/service";

const schema = z.discriminatedUnion("action", [z.object({ action: z.literal("APPROVE") }), z.object({ action: z.literal("REJECT"), reason: z.string().trim().min(3).max(200) })]);

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["LENDER"]);
  const { id } = await params;
  const body = await parseJson(req, schema);
  if (body.action === "APPROVE") await approveDrawdown(id, actor.userId);
  else await rejectDrawdown(id, actor.userId, body.reason);
  return ok({ done: true });
});
