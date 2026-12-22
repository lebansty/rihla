import { ok, route } from "@/lib/http";
import { startSession } from "@/lib/auth/actor";
import { registerAgency } from "@/modules/identity/service";

export const POST = route(async (req) => {
  const { userId } = await registerAgency(await req.formData());
  const app = await startSession(req, { uid: userId, role: "AGENCY" });
  return ok({ redirect: "/agency", ...app }, 201);
});
