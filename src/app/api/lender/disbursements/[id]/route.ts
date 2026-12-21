import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { completeDisbursement, getCollection } from "@/modules/payments/collections";

/** "Disburse now" — the finance partner pays the freight to Rihla immediately (simulated). */
export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["LENDER"]);
  const { id } = await params;
  await completeDisbursement(id, actor.userId);
  const c = await getCollection(id);
  return ok({ status: c?.status, ref: c?.providerRef });
});
