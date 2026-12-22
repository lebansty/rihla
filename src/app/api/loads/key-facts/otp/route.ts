import { ok, route } from "@/lib/http";
import { assertVerified, requireActor } from "@/lib/auth/actor";
import { issueOtp } from "@/modules/identity/otp";
import { maskPhone } from "@/lib/phone";

/** Sends an OTP (to the agency user's email if set up, otherwise their phone) to accept the Pay Later key facts. */
export const POST = route(async () => {
  const actor = await requireActor(["AGENCY"]);
  assertVerified(actor);
  const { demo, sentTo } = await issueOtp(actor.phone, "KEY_FACTS");
  return ok({ sentTo: sentTo ?? maskPhone(actor.phone), demo });
});
