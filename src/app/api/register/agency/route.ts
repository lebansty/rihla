import { ok, route } from "@/lib/http";
import { setSessionCookie } from "@/lib/auth/actor";
import { registerAgency } from "@/modules/identity/service";

export const POST = route(async (req) => {
  const { userId } = await registerAgency(await req.formData());
  await setSessionCookie({ uid: userId, role: "AGENCY" });
  return ok({ redirect: "/agency" }, 201);
});
