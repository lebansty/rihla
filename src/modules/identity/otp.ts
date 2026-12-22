import "server-only";
import { createHash, randomInt } from "crypto";
import type { OtpPurpose } from "@prisma/client";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { AppError, badRequest } from "@/lib/http";
import { mailEnabled, maskEmail, sendMail } from "@/lib/mail";
import { checkSmsVerification, smsProvider, startSmsVerification, twilioVerifyEnabled } from "./sms";

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
/** Stored as codeHash when Twilio Verify made the code: Twilio checks it, Rihla never sees it. */
const TWILIO_VERIFY = "twilio:verify";

/** Real SMS through Twilio? When it is set up, every number gets its code by SMS. */
function realSms(): boolean {
  return twilioVerifyEnabled();
}

function hash(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}:${config().SESSION_SECRET}`).digest("hex");
}

/**
 * With Twilio Verify on, every number gets its code by SMS. Otherwise the account's email (or, when registering, the
 * email typed in the form) if email sending is set up; else the console SMS provider (local development), where
 * TEST_OTP_CODE, when set, makes the code fixed for automated tests.
 */
async function emailFor(phone: string, given?: string | null): Promise<string | null> {
  if (!mailEnabled()) return null;
  if (given) return given;
  const user = await db.user.findUnique({ where: { phone }, select: { email: true } });
  return user?.email ?? null;
}

/** Generate and send an OTP. Rate limited per phone number. */
export async function issueOtp(phone: string, purpose: OtpPurpose, opts: { email?: string | null } = {}): Promise<{ demo: boolean; sentTo: string | null }> {
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const recent = await db.otp.count({ where: { phone, createdAt: { gte: since } } });
  if (recent >= config().OTP_MAX_PER_10_MIN) {
    throw new AppError(429, "Too many OTP requests. Please wait a few minutes and try again.", "RATE_LIMITED");
  }
  if (realSms()) {
    await startSmsVerification(phone);
    await db.otp.create({
      data: { phone, purpose, codeHash: TWILIO_VERIFY, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });
    return { demo: false, sentTo: null };
  }
  const email = await emailFor(phone, opts.email);
  const code = (!email && config().TEST_OTP_CODE) || String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await db.otp.create({
    data: { phone, purpose, codeHash: hash(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  const message = `Your Rihla verification code is ${code}. It expires in 5 minutes.`;
  if (email) {
    try {
      await sendMail(
        email,
        `${code} is your Rihla code`,
        `${message}\n\nIf you did not ask for this code, you can ignore this email.`,
        `<div style="font-family:Inter,Arial,sans-serif;color:#0B1F3A"><p>Your Rihla verification code is</p><p style="font-size:32px;font-weight:700;letter-spacing:6px;color:#0C8A8A">${code}</p><p>It expires in 5 minutes. If you did not ask for this code, you can ignore this email.</p></div>`,
      );
    } catch (e) {
      console.error("[otp] email failed", (e as Error).message);
      await db.otp.delete({ where: { id: row.id } });
      throw new AppError(502, "We couldn't send the code to your email. Check the address and try again.", "EMAIL_FAILED");
    }
    return { demo: false, sentTo: maskEmail(email) };
  }
  await smsProvider().send(phone, message);
  return { demo: false, sentTo: null };
}

/** Verify and consume an OTP. Throws a 400 on failure. */
export async function verifyOtp(phone: string, purpose: OtpPurpose, code: string, _opts: { email?: string | null } = {}): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw badRequest("Enter the 6-digit code", "OTP_INVALID");
  const otp = await db.otp.findFirst({
    where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) {
    throw badRequest("Code expired or not requested. Tap 'Send code' again.", "OTP_EXPIRED");
  }
  if (otp.attempts >= MAX_ATTEMPTS) throw badRequest("Too many wrong attempts. Request a new code.", "OTP_LOCKED");
  if (otp.codeHash === TWILIO_VERIFY) {
    const result = await checkSmsVerification(phone, code);
    if (result === "expired") {
      await db.otp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
      throw badRequest("Code expired or not requested. Tap 'Send code' again.", "OTP_EXPIRED");
    }
    if (result === "wrong") {
      await db.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw badRequest("Incorrect code", "OTP_INVALID");
    }
  } else if (otp.codeHash !== hash(phone, code)) {
    await db.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw badRequest("Incorrect code", "OTP_INVALID");
  }
  await db.otp.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
}
