import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { addClearingAgent, listClearingAgents } from "@/modules/identity/service";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const actor = await requireActor(["AGENCY"]);
  return ok({ clearingAgents: await listClearingAgents(actor.orgId!) });
});

/** Body: {name?, phone} (phone with country code). */
export const POST = route(async (req) => {
  const actor = await requireActor(["AGENCY"]);
  const agent = await addClearingAgent(actor, await req.json().catch(() => ({})));
  return ok({ clearingAgent: agent }, 201);
});
