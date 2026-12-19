import "server-only";
import { config } from "@/lib/config";
import { RazorpayXTestAdapter } from "./razorpayx";
import { SimulatedLenderAdapter } from "./simulated";
import type { LenderAdapter } from "./types";

export type { LenderAdapter } from "./types";
export { fakeRef } from "./simulated";

const g = globalThis as unknown as { __rihlaLender?: LenderAdapter };

export function lender(): LenderAdapter {
  if (g.__rihlaLender) return g.__rihlaLender;
  const c = config();
  if (c.LENDER_ADAPTER === "razorpayx_test") {
    if (!c.RAZORPAYX_KEY_ID || !c.RAZORPAYX_KEY_SECRET || !c.RAZORPAYX_ACCOUNT_NUMBER) {
      throw new Error("LENDER_ADAPTER=razorpayx_test needs RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET and RAZORPAYX_ACCOUNT_NUMBER");
    }
    g.__rihlaLender = new RazorpayXTestAdapter({
      baseUrl: c.RAZORPAYX_BASE_URL,
      keyId: c.RAZORPAYX_KEY_ID,
      keySecret: c.RAZORPAYX_KEY_SECRET,
      accountNumber: c.RAZORPAYX_ACCOUNT_NUMBER,
    });
  } else {
    g.__rihlaLender = new SimulatedLenderAdapter();
  }
  return g.__rihlaLender;
}
