import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { awardBid } from "@/modules/marketplace/bids";

/** Agency awards a bid. The answer may ask for a key-facts OTP, a top-up, an email, or a Tabby redirect first. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string; bidId: string }> }) => {
  const actor = await requireActor(["AGENCY"]);
  const { id, bidId } = await params;
  const body = await req.json().catch(() => ({}));
  return ok(await awardBid(actor, id, bidId, body));
});
