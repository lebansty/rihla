import "server-only";
import { config } from "@/lib/config";
import { AppError } from "@/lib/http";

export interface SmsProvider {
  send(to: string, message: string): Promise<void>;
}

/** Development / demo provider: writes the message to the server log instead of sending an SMS. */
export class ConsoleSmsProvider implements SmsProvider {
  async send(to: string, message: string): Promise<void> {
    console.log(`[sms:console] to=${to} :: ${message}`);
  }
}

export function smsProvider(): SmsProvider {
  return new ConsoleSmsProvider();
}

/**
 * Twilio Verify: Twilio makes the code, sends the SMS and checks it. Rihla never sees the code.
 * On when SMS_PROVIDER=twilio_verify, the Verify service SID is set, and either an API key + secret or the
 * Account SID + Auth Token is set.
 */
export function twilioVerifyEnabled(): boolean {
  const c = config();
  return c.SMS_PROVIDER === "twilio_verify" && !!c.TWILIO_VERIFY_SERVICE_SID && !!twilioAuth();
}

/** Basic-auth pair: an API key + secret when set (preferred), else Account SID + Auth Token. */
function twilioAuth(): string | null {
  const c = config();
  if (c.TWILIO_API_KEY_SID && c.TWILIO_API_KEY_SECRET) return `${c.TWILIO_API_KEY_SID}:${c.TWILIO_API_KEY_SECRET}`;
  if (c.TWILIO_ACCOUNT_SID && c.TWILIO_AUTH_TOKEN) return `${c.TWILIO_ACCOUNT_SID}:${c.TWILIO_AUTH_TOKEN}`;
  return null;
}

async function twilio(path: string, body: Record<string, string>): Promise<{ status: number; json: Record<string, unknown> }> {
  const c = config();
  const auth = Buffer.from(twilioAuth() ?? "").toString("base64");
  let res: Response;
  try {
    res = await fetch(`https://verify.twilio.com/v2/Services/${c.TWILIO_VERIFY_SERVICE_SID}/${path}`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error("[sms:twilio] network error", (e as Error).message);
    throw new AppError(502, "We couldn't send the SMS right now. Please try again in a moment.", "SMS_FAILED");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

/** Ask Twilio to text a new code to this number. */
export async function startSmsVerification(phone: string): Promise<void> {
  const { status, json } = await twilio("Verifications", { To: phone, Channel: "sms" });
  if (status < 300) return;
  const code = Number(json.code);
  console.error(`[sms:twilio] send failed status=${status} code=${code} ${String(json.message ?? "")}`);
  if (code === 60203 || status === 429) {
    throw new AppError(429, "Too many codes sent to this number. Please wait 10 minutes and try again.", "RATE_LIMITED");
  }
  if (code === 60200 || code === 60205 || code === 21211 || code === 21614) {
    throw new AppError(400, "We couldn't send an SMS to this number. Check it is a mobile number and try again.", "SMS_BAD_NUMBER");
  }
  if (code === 60410 || code === 60605) {
    throw new AppError(400, "SMS codes can't be sent to this number right now. Please contact support.", "SMS_BLOCKED");
  }
  throw new AppError(502, "We couldn't send the SMS right now. Please try again in a moment.", "SMS_FAILED");
}

/**
 * Check a code with Twilio. "approved" → true; a wrong code → false.
 * Twilio answers 404 when there is no pending code (expired, already used, or too many tries): "expired".
 */
export async function checkSmsVerification(phone: string, code: string): Promise<"approved" | "wrong" | "expired"> {
  const { status, json } = await twilio("VerificationCheck", { To: phone, Code: code });
  if (status === 404 || Number(json.code) === 20404 || Number(json.code) === 60202) return "expired";
  if (status >= 300) {
    console.error(`[sms:twilio] check failed status=${status} code=${String(json.code)} ${String(json.message ?? "")}`);
    throw new AppError(502, "We couldn't check the code right now. Please try again in a moment.", "SMS_FAILED");
  }
  return json.status === "approved" ? "approved" : "wrong";
}
