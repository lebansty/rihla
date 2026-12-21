import "server-only";
import { config } from "@/lib/config";
import { RazorpayXTestAdapter } from "./razorpayx";
import { SimulatedPayoutRail } from "./simulated";
import type { PayoutRail } from "./types";

export type { PayoutRail } from "./types";

const g = globalThis as unknown as { __rihlaRail?: PayoutRail };

/** Rihla's payout account (Rihla → driver). */
export function rail(): PayoutRail {
  if (g.__rihlaRail) return g.__rihlaRail;
  const c = config();
  if (c.PAYOUT_RAIL === "razorpayx_test") {
    if (!c.RAZORPAYX_KEY_ID || !c.RAZORPAYX_KEY_SECRET || !c.RAZORPAYX_ACCOUNT_NUMBER) {
      throw new Error("PAYOUT_RAIL=razorpayx_test needs RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET and RAZORPAYX_ACCOUNT_NUMBER");
    }
    g.__rihlaRail = new RazorpayXTestAdapter({
      baseUrl: c.RAZORPAYX_BASE_URL,
      keyId: c.RAZORPAYX_KEY_ID,
      keySecret: c.RAZORPAYX_KEY_SECRET,
      accountNumber: c.RAZORPAYX_ACCOUNT_NUMBER,
    });
  } else {
    g.__rihlaRail = new SimulatedPayoutRail();
  }
  return g.__rihlaRail;
}
