import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { previewKeyFacts } from "@/modules/marketplace/service";

const schema = z.object({
  price: z.number().positive(),
  tenorDays: z.union([z.literal(30), z.literal(45), z.literal(60)]),
  pickupDate: z.coerce.date(),
  durationSeconds: z.number().int().nonnegative(),
});

export const POST = route(async (req) => {
  const actor = await requireActor(["AGENCY"]);
  const i = await parseJson(req, schema);
  return ok(await previewKeyFacts(actor, i.price, i.tenorDays, i.pickupDate, i.durationSeconds));
});
