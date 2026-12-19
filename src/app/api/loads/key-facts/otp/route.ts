import { ok, route } from "@/lib/http";
import { assertVerified, requireActor } from "@/lib/auth/actor";
import { issueOtp } from "@/modules/identity/otp";
import { maskPhone } from "@/lib/phone";

/** Sends an OTP to the agency user's own phone to accept the Pay Later key facts. */
export const POST = route(async () => {
  const actor = await requireActor(["AGENCY"]);
  assertVerified(actor);
  const { demo } = await issueOtp(actor.phone, "KEY_FACTS");
  return ok({ sentTo: maskPhone(actor.phone), demo });
});
