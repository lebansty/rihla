import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { checkoutLoadWithTabby } from "@/modules/marketplace/service";

/** Agency: try the Tabby checkout again for a load that is still waiting for payment. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["AGENCY"]);
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { buyerEmail?: unknown };
  const res = await checkoutLoadWithTabby(actor, id, typeof body.buyerEmail === "string" ? body.buyerEmail : undefined);
  return ok({ redirect: res.url, rejection: res.rejection });
});
