import { z } from "zod";
import { capacityFor, VEHICLE_TYPE_VALUES } from "@/modules/fleet/vehicleTypes";

const lat = z.number().min(-90).max(90);
/** Optional cargo dimension in metres (empty / 0 = not given). */
const metres = (label: string) =>
  z.preprocess((v) => (v === "" || v === null || v === 0 ? undefined : v), z.number().positive(`${label} must be more than 0`).max(30, `${label}: at most 30 m`).optional());
const lng = z.number().min(-180).max(180);

export const postLoadSchema = z
  .object({
    pickup: z.object({ address: z.string().trim().min(3).max(300), lat, lng }),
    drop: z.object({ address: z.string().trim().min(3).max(300), lat, lng }),
    pickupWindowStart: z.coerce.date(),
    pickupWindowEnd: z.coerce.date(),
    goodsType: z.string().trim().min(2, "Describe the goods").max(80),
    weightTonnes: z.number().positive("Weight must be more than 0").max(250, "Max 250 tonnes"),
    lengthM: metres("Length"),
    widthM: metres("Width"),
    heightM: metres("Height"),
    /** Number of pieces / packages (optional). */
    pieces: z.preprocess((v) => (v === "" || v === null || v === 0 ? undefined : v), z.number().int("Pieces must be a whole number").positive().max(100_000, "At most 100,000 pieces").optional()),
    vehicleType: z.enum(VEHICLE_TYPE_VALUES, { message: "Choose the vehicle you need" }),
    /** Whether the driver needs the receiver's delivery code to complete delivery. Defaults to yes. */
    deliveryOtpRequired: z.boolean().default(true),
    /** Price in major units (e.g. rupees); converted to minor units on the server. */
    price: z.number().positive("Enter a price").max(10_000_000),
    paymentMethod: z.enum(["PAY_LATER", "DIRECT", "TABBY"]),
    tenorDays: z.union([z.literal(30), z.literal(45), z.literal(60)]).optional(),
    keyFactsOtp: z.string().optional(),
    /** Tabby needs a buyer email. */
    buyerEmail: z.string().trim().email("Enter a valid email").max(120).optional(),
  })
  .refine((v) => v.weightTonnes <= (capacityFor(v.vehicleType) ?? Infinity), {
    message: "Too heavy for this vehicle — choose a bigger vehicle or lower the weight",
    path: ["weightTonnes"],
  })
  .refine((v) => v.pickupWindowEnd > v.pickupWindowStart, { message: "Pickup window end must be after the start", path: ["pickupWindowEnd"] })
  .refine((v) => v.paymentMethod !== "PAY_LATER" || v.tenorDays !== undefined, { message: "Choose a Pay Later tenor", path: ["tenorDays"] })
  .refine((v) => v.paymentMethod !== "TABBY" || !!v.buyerEmail, { message: "Tabby needs your email address", path: ["buyerEmail"] });

export type PostLoadInput = z.infer<typeof postLoadSchema>;

export const bidSchema = z.object({
  /** Major units (e.g. rupees / dirhams). Any price: drivers may bid above or below the posted price. */
  amount: z.number().positive("Enter your price").max(10_000_000),
  note: z.string().trim().max(200, "Keep the note under 200 characters").optional(),
});

export const awardSchema = z.object({
  /** Pay Later above the posted price: OTP accepting the new key facts. */
  otp: z.string().regex(/^\d{6}$/).optional(),
  /** Direct above the posted price: the agency confirms paying Rihla the difference. */
  confirmTopUp: z.boolean().optional(),
  /** Tabby above the posted price: new checkout for the bid amount. */
  buyerEmail: z.string().trim().email("Enter a valid email").max(120).optional(),
});
