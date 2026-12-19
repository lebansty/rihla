import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { activeFleet } from "@/modules/tracking/service";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireActor(["ADMIN"]);
  return ok({ trucks: await activeFleet() });
});
