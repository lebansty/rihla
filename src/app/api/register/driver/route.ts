import { ok, route } from "@/lib/http";
import { setSessionCookie } from "@/lib/auth/actor";
import { registerDriver } from "@/modules/identity/service";

export const POST = route(async (req) => {
  const { userId } = await registerDriver(await req.formData());
  await setSessionCookie({ uid: userId, role: "DRIVER" });
  return ok({ redirect: "/driver/profile?welcome=1" }, 201);
});
