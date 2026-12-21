import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { decideMockCheckout } from "@/modules/payments/collections";

const schema = z.object({ decision: z.enum(["approve", "reject", "cancel"]) });

/** Buttons on the mock BNPL checkout page (TABBY_MODE=mock only). Answers where to send the browser next. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["AGENCY", "ADMIN"]);
  const { id } = await params;
  const { decision } = await parseJson(req, schema);
  return ok({ redirect: await decideMockCheckout(actor, id, decision) });
});
