import "server-only";
import { z } from "zod";

const int = (def: number) => z.coerce.number().int().default(def);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(16).default("dev-only-insecure-session-secret-change-me"),
  DEFAULT_CURRENCY: z.enum(["INR", "AED", "SAR"]).default("INR"),
  DEFAULT_COUNTRY: z.enum(["IN", "AE", "SA"]).default("IN"),

  OSRM_BASE_URL: z.string().default("https://router.project-osrm.org"),
  NOMINATIM_BASE_URL: z.string().default("https://nominatim.openstreetmap.org"),
  GEO_USER_AGENT: z.string().default("RihlaDemo/0.1 (investor demo; self-hosted)"),

  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  /** Cloudflare R2 names, used when the matching S3_* setting is empty. The endpoint is derived from the account id. */
  R2_ACCOUNT_ID: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  LOCAL_UPLOAD_DIR: z.string().default("./.uploads"),

  /** Rihla's payout account (Rihla → driver). razorpayx_test needs test-mode keys (rzp_test_…). */
  PAYOUT_RAIL: z.enum(["simulated", "razorpayx_test"]).default("simulated"),
  RAZORPAYX_BASE_URL: z.string().default("https://api.razorpay.com/v1"),
  RAZORPAYX_KEY_ID: z.string().optional(),
  RAZORPAYX_KEY_SECRET: z.string().optional(),
  RAZORPAYX_ACCOUNT_NUMBER: z.string().optional(),

  /** Tabby BNPL (AED/SAR only). "mock" = built-in test checkout; "sandbox" = Tabby test API with sk_test_ keys. */
  TABBY_MODE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["off", "mock", "sandbox"]).optional()),
  TABBY_API_BASE: z.string().default("https://api.tabby.ai"),
  TABBY_SECRET_KEY: z.string().optional(),
  TABBY_MERCHANT_CODE: z.string().optional(),
  /** Random value Tabby sends back in the X-Auth-Key header of every webhook. */
  TABBY_WEBHOOK_SECRET: z.string().optional(),

  FEE_BPS_30: int(150),
  FEE_BPS_45: int(225),
  FEE_BPS_60: int(300),
  LATE_FEE_BPS_PER_MONTH: int(200),
  CONFIRM_WINDOW_HOURS: int(24),
  DRAWDOWN_AUTO_APPROVE_MS: int(2000),
  PAYOUT_AUTO_COMPLETE_MS: int(3000),
  SIMULATION_SECONDS: int(60),
  OTP_MAX_PER_10_MIN: int(5),
  /** "twilio_verify" sends real SMS codes through Twilio Verify (needs the three TWILIO_* values); "console" logs them. */
  SMS_PROVIDER: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["console", "twilio_verify"]).default("console")),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  /** Preferred over the Auth Token: an API key (SK…) and its secret. Used when both are set. */
  TWILIO_API_KEY_SID: z.string().optional(),
  TWILIO_API_KEY_SECRET: z.string().optional(),
  /** The Verify service (VA…), not an API key (SK…). */
  TWILIO_VERIFY_SERVICE_SID: z.string().optional(),
  /** Local development and automated tests only: a fixed code for every number when no real SMS/email is sent. Never set it on the server. */
  TEST_OTP_CODE: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{6}$/).optional()),
  /** Email (OTP codes). Any SMTP server; for Gmail: smtp.gmail.com, 465, your address, a 16-character App password. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: int(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** Sender shown in the inbox, e.g. "Rihla <you@gmail.com>". Defaults to SMTP_USER. */
  MAIL_FROM: z.string().optional(),
  /** Demo FX used only to aggregate GCC trips into the default currency on dashboards. */
  FX_AED_TO_INR: z.coerce.number().default(22.7),
  FX_SAR_TO_INR: z.coerce.number().default(22.2),
}).transform((c) => ({
  ...c,
  // Tabby is no longer offered for new loads; the code stays only for loads that already used it.
  TABBY_MODE: c.TABBY_MODE ?? "off",
  S3_ENDPOINT: c.S3_ENDPOINT || (c.R2_ACCOUNT_ID ? `https://${c.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined),
  S3_BUCKET: c.S3_BUCKET || c.R2_BUCKET_NAME,
  S3_ACCESS_KEY_ID: c.S3_ACCESS_KEY_ID || c.R2_ACCESS_KEY_ID,
  S3_SECRET_ACCESS_KEY: c.S3_SECRET_ACCESS_KEY || c.R2_SECRET_ACCESS_KEY,
}));

export type AppConfig = z.infer<typeof schema>;

let cached: AppConfig | null = null;
export function config(): AppConfig {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

export function feeTable(): Record<number, number> {
  const c = config();
  return { 30: c.FEE_BPS_30, 45: c.FEE_BPS_45, 60: c.FEE_BPS_60 };
}

export function s3Enabled(): boolean {
  const c = config();
  return Boolean(c.S3_BUCKET && c.S3_ACCESS_KEY_ID && c.S3_SECRET_ACCESS_KEY);
}
