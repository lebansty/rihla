import { z } from "zod";

export const DIAL_CODES = [
  { dial: "+91", country: "IN", label: "India (+91)", localDigits: 10, mobile: /^[6-9]\d{9}$/, tz: "Asia/Kolkata" },
  { dial: "+971", country: "AE", label: "UAE (+971)", localDigits: 9, mobile: /^5\d{8}$/, tz: "Asia/Dubai" },
  { dial: "+966", country: "SA", label: "Saudi Arabia (+966)", localDigits: 9, mobile: /^5\d{8}$/, tz: "Asia/Riyadh" },
] as const;

export type DialCode = (typeof DIAL_CODES)[number]["dial"];

/** E.164 mobile number for one of the supported countries. */
export const mobileSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\+(91[6-9]\d{9}|9715\d{8}|9665\d{8})$/, "Enter a valid mobile number with country code"));

/** Any phone (landline allowed) with a country code. */
export const anyPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\+\d{8,15}$/, "Enter a valid phone number with country code"));

export function joinPhone(dial: string, local: string): string {
  return `${dial}${local.replace(/\D/g, "").replace(/^0+/, "")}`;
}

export function countryForPhone(phone: string): { country: string; tz: string } {
  const match = DIAL_CODES.find((d) => phone.startsWith(d.dial));
  return match ? { country: match.country, tz: match.tz } : { country: "IN", tz: "Asia/Kolkata" };
}

export function maskPhone(phone: string): string {
  return phone.length > 6 ? `${phone.slice(0, phone.length - 6)}••••${phone.slice(-2)}` : phone;
}
