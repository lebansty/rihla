import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { submitReview } from "@/modules/reviews/service";

/** The agency rates the driver, or the driver rates the agency, after delivery. Body: {rating: 1-5, comment?}. */
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["AGENCY", "DRIVER"]);
  const { id } = await params;
  const review = await submitReview(actor, id, await req.json().catch(() => ({})));
  return ok({ review }, 201);
});
