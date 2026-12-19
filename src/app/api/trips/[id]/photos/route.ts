import { z } from "zod";
import { ok, route } from "@/lib/http";
import { requireActor } from "@/lib/auth/actor";
import { addTripPhoto } from "@/modules/trips/service";

const kind = z.enum(["PICKUP_PHOTO", "POD"]);

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(["DRIVER"]);
  const { id } = await params;
  const form = await req.formData();
  const doc = await addTripPhoto(actor, id, kind.parse(form.get("kind")), form.get("file"));
  return ok({ id: doc.id }, 201);
});
