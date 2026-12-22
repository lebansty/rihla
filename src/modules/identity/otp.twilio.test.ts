/** Real SMS codes (Twilio Verify, mocked): every number needs the texted code; the test code is never accepted. */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const started: string[] = [];
let pending: Record<string, string> = {};
vi.mock("./sms", () => ({
  twilioVerifyEnabled: () => true,
  smsProvider: () => ({ send: async () => {} }),
  startSmsVerification: async (phone: string) => {
    started.push(phone);
    pending[phone] = "482913";
  },
  checkSmsVerification: async (phone: string, code: string) => {
    if (!pending[phone]) return "expired";
    if (pending[phone] !== code) return "wrong";
    delete pending[phone];
    return "approved";
  },
}));

const { db } = await import("@/lib/db");
const { issueOtp, verifyOtp } = await import("./otp");
const TEST_CODE = "123456";

const REAL = "+919999900088";
const SEEDED = "+919000000001";

beforeEach(async () => {
  started.length = 0;
  pending = {};
  await db.otp.deleteMany({ where: { phone: { in: [REAL, SEEDED] } } });
});
afterAll(async () => {
  await db.otp.deleteMany({ where: { phone: { in: [REAL, SEEDED] } } });
});

describe("Twilio Verify OTP", () => {
  it("texts a real number and accepts only the texted code, once", async () => {
    const res = await issueOtp(REAL, "LOGIN");
    expect(res).toEqual({ demo: false, sentTo: null });
    expect(started).toEqual([REAL]);
    await expect(verifyOtp(REAL, "LOGIN", TEST_CODE)).rejects.toMatchObject({ status: 400, code: "OTP_INVALID" });
    await expect(verifyOtp(REAL, "LOGIN", "482913")).resolves.toBeUndefined();
    await expect(verifyOtp(REAL, "LOGIN", "482913")).rejects.toMatchObject({ status: 400 });
  });

  it("refuses the test code for a real number that asked for no code", async () => {
    await expect(verifyOtp(REAL, "REGISTER", TEST_CODE)).rejects.toMatchObject({ status: 400, code: "OTP_EXPIRED" });
  });

  it("reports an expired code when Twilio has none pending", async () => {
    await issueOtp(REAL, "LOGIN");
    pending = {};
    await expect(verifyOtp(REAL, "LOGIN", "482913")).rejects.toMatchObject({ code: "OTP_EXPIRED" });
  });

  it("locks after 5 wrong codes", async () => {
    await issueOtp(REAL, "KEY_FACTS");
    for (let i = 0; i < 5; i++) await expect(verifyOtp(REAL, "KEY_FACTS", "000000")).rejects.toMatchObject({ code: "OTP_INVALID" });
    await expect(verifyOtp(REAL, "KEY_FACTS", "482913")).rejects.toMatchObject({ code: "OTP_LOCKED" });
  });

  it("texts the seeded test numbers too: no number keeps a fixed code", async () => {
    await issueOtp(SEEDED, "LOGIN");
    expect(started).toEqual([SEEDED]);
    await expect(verifyOtp(SEEDED, "LOGIN", TEST_CODE)).rejects.toMatchObject({ code: "OTP_INVALID" });
  });
});
