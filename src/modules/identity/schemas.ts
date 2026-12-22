import { z } from "zod";
import { anyPhoneSchema, mobileSchema } from "@/lib/phone";
import { normalizeVehicleNumber, VEHICLE_NUMBER_RE, VEHICLE_TYPE_VALUES } from "@/modules/fleet/vehicleTypes";

const upperNoSpaces = (v: string) => v.replace(/\s+/g, "").toUpperCase();

/** Optional email: where OTP codes are sent when email sending is set up. Empty = none. */
export const optionalEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(160)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.email("Enter a valid email address").optional());

/** A customs clearing agent the agency works with: phone with country code, name optional. */
export const clearingAgentSchema = z.object({
  name: z
    .string()
    .trim()
    .max(80, "At most 80 characters")
    .optional()
    .transform((v) => (v ? v : undefined)),
  phone: anyPhoneSchema,
});
export type ClearingAgentInput = z.infer<typeof clearingAgentSchema>;

export const MAX_CLEARING_AGENTS = 10;

export const clearingAgentsSchema = z
  .array(clearingAgentSchema)
  .max(MAX_CLEARING_AGENTS, `Add at most ${MAX_CLEARING_AGENTS} clearing agents`)
  .refine((a) => new Set(a.map((x) => x.phone)).size === a.length, "The same clearing agent number is listed twice");

export const agencyRegistrationSchema = z.object({
  companyName: z.string().trim().min(2, "At least 2 characters").max(120, "At most 120 characters"),
  vatNumber: z
    .string()
    .transform(upperNoSpaces)
    .pipe(z.string().regex(/^[A-Z0-9]{5,20}$/, "Letters and numbers only, 5–20 characters")),
  companyRegNumber: z
    .string()
    .transform(upperNoSpaces)
    .pipe(z.string().regex(/^[A-Z0-9/-]{4,30}$/, "Letters, numbers, '-' or '/', 4–30 characters")),
  phone: mobileSchema,
  companyPhone: anyPhoneSchema,
  contactName: z.string().trim().min(2).max(80).optional(),
  email: optionalEmailSchema,
  /** Optional: customs clearing agents (more can be added later on the profile). */
  clearingAgents: clearingAgentsSchema.default([]),
});

export const driverRegistrationSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(80, "At most 80 characters"),
  companyName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined)),
  vehicleType: z.enum(VEHICLE_TYPE_VALUES, { message: "Choose your vehicle type" }),
  vehicleNumber: z
    .string()
    .transform(normalizeVehicleNumber)
    .pipe(z.string().regex(VEHICLE_NUMBER_RE, "Letters and numbers only, 4–15 characters")),
  licenceNumber: z
    .string()
    .transform(upperNoSpaces)
    .pipe(z.string().regex(/^[A-Z0-9/-]{6,20}$/, "Letters, numbers, '-' or '/', 6–20 characters")),
  phone: mobileSchema,
  email: optionalEmailSchema,
});

export const otpCodeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code");
