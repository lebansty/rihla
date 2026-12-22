import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { mobileSchema } from "@/lib/phone";
import { startSession } from "@/lib/auth/actor";
import { ROLE_HOME } from "@/lib/auth/jwt";
import { loginWithOtp } from "@/modules/identity/service";
import { otpCodeSchema } from "@/modules/identity/schemas";

const schema = z.object({ phone: mobileSchema, otp: otpCodeSchema });

export const POST = route(async (req) => {
  const { phone, otp } = await parseJson(req, schema);
  const { userId, role } = await loginWithOtp(phone, otp);
  const app = await startSession(req, { uid: userId, role });
  return ok({ redirect: ROLE_HOME[role], ...app });
});
