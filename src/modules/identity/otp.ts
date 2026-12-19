import "server-only";
import { createHash, randomInt } from "crypto";
import type { OtpPurpose } from "@prisma/client";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { AppError, badRequest } from "@/lib/http";
import { smsProvider } from "./sms";

export const DEMO_OTP = "123456";
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function hash(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}:${config().SESSION_SECRET}`).digest("hex");
}

/** Generate and "send" an OTP. Rate limited per phone number. */
export async function issueOtp(phone: string, purpose: OtpPurpose): Promise<{ demo: boolean }> {
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const recent = await db.otp.count({ where: { phone, createdAt: { gte: since } } });
  if (recent >= config().OTP_MAX_PER_10_MIN) {
    throw new AppError(429, "Too many OTP requests. Please wait a few minutes and try again.", "RATE_LIMITED");
  }
  const demo = config().DEMO_MODE;
  const code = demo ? DEMO_OTP : String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.otp.create({
    data: { phone, purpose, codeHash: hash(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  await smsProvider().send(phone, `Your Rihla verification code is ${code}. It expires in 5 minutes.`);
  return { demo };
}

/** Verify and consume an OTP. Throws a 400 on failure. */
export async function verifyOtp(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw badRequest("Enter the 6-digit code", "OTP_INVALID");
  const otp = await db.otp.findFirst({
    where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) {
    // Demo convenience: the fixed demo code is always accepted.
    if (config().DEMO_MODE && code === DEMO_OTP) return;
    throw badRequest("Code expired or not requested. Tap 'Send code' again.", "OTP_EXPIRED");
  }
  if (otp.attempts >= MAX_ATTEMPTS) throw badRequest("Too many wrong attempts. Request a new code.", "OTP_LOCKED");
  if (otp.codeHash !== hash(phone, code)) {
    await db.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw badRequest("Incorrect code", "OTP_INVALID");
  }
  await db.otp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
}
