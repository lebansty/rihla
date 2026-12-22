import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { mobileSchema } from "@/lib/phone";
import { requestOtp } from "@/modules/identity/service";
import { optionalEmailSchema } from "@/modules/identity/schemas";

const schema = z.object({ phone: mobileSchema, purpose: z.enum(["LOGIN", "REGISTER"]), email: optionalEmailSchema });

export const POST = route(async (req) => {
  const { phone, purpose, email } = await parseJson(req, schema);
  const res = await requestOtp(phone, purpose, email);
  return ok({ sent: true, demo: res.demo, sentTo: res.sentTo });
});
