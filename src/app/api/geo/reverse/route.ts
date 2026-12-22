import { z } from "zod";
import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { reversePlace } from "@/lib/geo/services";

const q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

/** Address for a point picked on the map. Falls back to "lat, lng" when Nominatim is unavailable. */
export const GET = route(async (req) => {
  await requireActor();
  const url = new URL(req.url);
  const { lat, lng } = q.parse({ lat: url.searchParams.get("lat"), lng: url.searchParams.get("lng") });
  return ok({ label: await reversePlace(lat, lng), lat, lng });
});
