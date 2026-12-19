import { z } from "zod";
import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { getRoute } from "@/lib/geo/services";

const pt = z
  .string()
  .transform((s) => s.split(",").map(Number))
  .pipe(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]));

export const GET = route(async (req) => {
  await requireActor();
  const url = new URL(req.url);
  const from = pt.parse(url.searchParams.get("from"));
  const to = pt.parse(url.searchParams.get("to"));
  return ok(await getRoute(from, to));
});
