/** Email OTP: the code goes to the email, is random (never the test code), and the test code is refused. */
import { afterAll, describe, expect, it, vi } from "vitest";

const sent: { to: string; text: string }[] = [];
vi.mock("@/lib/mail", () => ({
  mailEnabled: () => true,
  sendMail: async (to: string, _subject: string, text: string) => {
    sent.push({ to, text });
  },
  maskEmail: (e: string) => `masked:${e}`,
}));

const { db } = await import("@/lib/db");
const { issueOtp, verifyOtp } = await import("./otp");
const TEST_CODE = "123456";

const PHONE = "+919999900077";

afterAll(async () => {
  await db.otp.deleteMany({ where: { phone: PHONE } });
});

describe("email OTP", () => {
  it("refuses the test code when the code goes by email, even with no code requested", async () => {
    await expect(verifyOtp(PHONE, "REGISTER", TEST_CODE, { email: "someone@example.com" })).rejects.toMatchObject({ status: 400 });
  });

  it("emails a random code and accepts only that code", async () => {
    const res = await issueOtp(PHONE, "REGISTER", { email: "someone@example.com" });
    expect(res).toEqual({ demo: false, sentTo: "masked:someone@example.com" });
    const mail = sent.at(-1)!;
    expect(mail.to).toBe("someone@example.com");
    const code = /(\d{6})/.exec(mail.text)![1];
    if (code !== TEST_CODE) await expect(verifyOtp(PHONE, "REGISTER", TEST_CODE, { email: "someone@example.com" })).rejects.toMatchObject({ status: 400 });
    await expect(verifyOtp(PHONE, "REGISTER", code, { email: "someone@example.com" })).resolves.toBeUndefined();
    // Used once only.
    await expect(verifyOtp(PHONE, "REGISTER", code, { email: "someone@example.com" })).rejects.toMatchObject({ status: 400 });
  });
});
