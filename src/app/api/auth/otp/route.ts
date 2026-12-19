import { z } from "zod";
import { ok, parseJson, route } from "@/lib/http";
import { mobileSchema } from "@/lib/phone";
import { requestOtp } from "@/modules/identity/service";

const schema = z.object({ phone: mobileSchema, purpose: z.enum(["LOGIN", "REGISTER"]) });

export const POST = route(async (req) => {
  const { phone, purpose } = await parseJson(req, schema);
  const res = await requestOtp(phone, purpose);
  return ok({ sent: true, demo: res.demo });
});
