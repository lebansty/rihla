import "server-only";
import { SimulatedLenderAdapter } from "./simulated";
import type { LenderAdapter } from "./types";

export type { LenderAdapter } from "./types";
export { fakeRef } from "./simulated";

const g = globalThis as unknown as { __rihlaLender?: LenderAdapter };

/** The finance partner. Only a simulated partner exists today (no lending API is integrated). */
export function lender(): LenderAdapter {
  if (!g.__rihlaLender) g.__rihlaLender = new SimulatedLenderAdapter();
  return g.__rihlaLender;
}
