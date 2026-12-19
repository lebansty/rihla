import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { completePayout } from "@/modules/payments/service";

/** "Pay now" — the finance partner completes a payout immediately (simulated). */
export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["LENDER"]);
  const { id } = await params;
  const p = await completePayout(id, actor.userId);
  return ok({ status: p.status, ref: p.lenderTxnRef });
});
