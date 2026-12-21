import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { listBidsForLoad, placeBid, withdrawBid } from "@/modules/marketplace/bids";

type Ctx = { params: Promise<{ id: string }> };

/** Agency (owner) or admin: all bids on a load. */
export const GET = route(async (_req, { params }: Ctx) => {
  const actor = await requireActor(["AGENCY", "ADMIN"]);
  const { id } = await params;
  return ok({ bids: await listBidsForLoad(actor, id) });
});

/** Driver: place a bid, or change their live bid. */
export const POST = route(async (req, { params }: Ctx) => {
  const actor = await requireActor(["DRIVER"]);
  const { id } = await params;
  const bid = await placeBid(actor, id, await req.json());
  return ok({ bidId: bid.id, amountMinor: bid.amountMinor, status: bid.status }, 201);
});

/** Driver: withdraw their live bid (?bidId=…). */
export const DELETE = route(async (req) => {
  const actor = await requireActor(["DRIVER"]);
  const bidId = new URL(req.url).searchParams.get("bidId") ?? "";
  await withdrawBid(actor, bidId);
  return ok({ ok: true });
});
