import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { searchPlaces } from "@/lib/geo/services";

export const GET = route(async (req) => {
  await requireActor();
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  const cc = url.searchParams.get("cc") ?? undefined;
  return ok({ results: await searchPlaces(q, cc?.replace(/[^a-z,]/gi, "")) });
});
