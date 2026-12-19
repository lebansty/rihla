import { z } from "zod";
import { TRUCK_TYPE_VALUES } from "@/modules/fleet/truckTypes";

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const postLoadSchema = z
  .object({
    pickup: z.object({ address: z.string().trim().min(3).max(300), lat, lng }),
    drop: z.object({ address: z.string().trim().min(3).max(300), lat, lng }),
    pickupWindowStart: z.coerce.date(),
    pickupWindowEnd: z.coerce.date(),
    goodsType: z.string().trim().min(2, "Describe the goods").max(80),
    weightTonnes: z.number().positive("Weight must be more than 0").max(60, "Max 60 tonnes"),
    truckType: z.enum(TRUCK_TYPE_VALUES),
    /** Price in major units (e.g. rupees); converted to minor units on the server. */
    price: z.number().positive("Enter a price").max(10_000_000),
    paymentMethod: z.enum(["PAY_LATER", "DIRECT"]),
    tenorDays: z.union([z.literal(30), z.literal(45), z.literal(60)]).optional(),
    keyFactsOtp: z.string().optional(),
  })
  .refine((v) => v.pickupWindowEnd > v.pickupWindowStart, { message: "Pickup window end must be after the start", path: ["pickupWindowEnd"] })
  .refine((v) => v.paymentMethod === "DIRECT" || v.tenorDays !== undefined, { message: "Choose a Pay Later tenor", path: ["tenorDays"] });

export type PostLoadInput = z.infer<typeof postLoadSchema>;
