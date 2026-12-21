import "server-only";
import { config } from "@/lib/config";
import { TabbyMockClient } from "./mock";
import { TabbySandboxClient } from "./sandbox";
import type { TabbyClient } from "./types";

export * from "./types";

const g = globalThis as unknown as { __rihlaTabby?: TabbyClient };

export function tabbyEnabled(): boolean {
  return config().TABBY_MODE !== "off";
}

export function tabbyCurrencyOk(currency: string): currency is "AED" | "SAR" {
  return currency === "AED" || currency === "SAR";
}

export function tabby(): TabbyClient {
  if (g.__rihlaTabby) return g.__rihlaTabby;
  const c = config();
  if (c.TABBY_MODE === "sandbox") {
    if (!c.TABBY_SECRET_KEY || !c.TABBY_MERCHANT_CODE) throw new Error("TABBY_MODE=sandbox needs TABBY_SECRET_KEY and TABBY_MERCHANT_CODE");
    g.__rihlaTabby = new TabbySandboxClient({ apiBase: c.TABBY_API_BASE, secretKey: c.TABBY_SECRET_KEY, merchantCode: c.TABBY_MERCHANT_CODE });
  } else if (c.TABBY_MODE === "mock") {
    g.__rihlaTabby = new TabbyMockClient();
  } else {
    throw new Error("Tabby is turned off (TABBY_MODE=off)");
  }
  return g.__rihlaTabby;
}
