import "dotenv/config";

// Tests never send real SMS, whatever .env says. The Twilio path is tested with a mocked Twilio (otp.twilio.test.ts).
process.env.SMS_PROVIDER = "console";
// Fixed code for numbers with no email (TEST_OTP_CODE is for local development and tests only, never the server).
process.env.TEST_OTP_CODE = "123456";
