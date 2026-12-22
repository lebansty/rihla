import { ok, route } from "@/lib/http";
import { startSession } from "@/lib/auth/actor";
import { registerDriver } from "@/modules/identity/service";

export const POST = route(async (req) => {
  const { userId } = await registerDriver(await req.formData());
  const app = await startSession(req, { uid: userId, role: "DRIVER" });
  return ok({ redirect: "/driver/profile?welcome=1", ...app }, 201);
});
