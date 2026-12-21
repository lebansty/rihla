/** Tabby BNPL (UAE / KSA). Amounts are minor units here; the client converts to Tabby's "123.45" strings. */
export type TabbyStatus = "CREATED" | "AUTHORIZED" | "CLOSED" | "REJECTED" | "EXPIRED";

export interface TabbyPayment {
  id: string;
  status: TabbyStatus;
  amountMinor: number;
  currency: string;
  capturedMinor: number;
  refundedMinor: number;
  referenceId: string | null;
  isTest: boolean;
}

export interface TabbySessionInput {
  amountMinor: number;
  currency: "AED" | "SAR";
  lang: "en" | "ar";
  buyer: { name: string; email: string; phone: string };
  shippingAddress: { city: string; address: string; zip: string };
  /** Our Collection id: Tabby's order.reference_id, used to find the collection again. */
  referenceId: string;
  description: string;
  item: { title: string; category: string };
  registeredSince: Date;
  urls: { success: string; cancel: string; failure: string };
}

export interface TabbySession {
  status: "created" | "rejected";
  paymentId: string | null;
  webUrl: string | null;
  rejectionReason: string | null;
}

export interface TabbyClient {
  readonly mode: "mock" | "sandbox";
  createSession(input: TabbySessionInput): Promise<TabbySession>;
  getPayment(paymentId: string): Promise<TabbyPayment>;
  /** Idempotent on referenceId. Partial capture leaves the payment AUTHORIZED; close() then cancels the rest. */
  capture(paymentId: string, amountMinor: number, currency: string, referenceId: string): Promise<TabbyPayment>;
  close(paymentId: string): Promise<TabbyPayment>;
  /** Only CLOSED payments can be refunded; idempotent on referenceId. */
  refund(paymentId: string, amountMinor: number, currency: string, referenceId: string, reason: string): Promise<TabbyPayment>;
}

export class TabbyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** AED / SAR have 2 decimals. 123450 → "1234.50". */
export function toTabbyAmount(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function fromTabbyAmount(v: string | number | null | undefined): number {
  return Math.round(Number(v ?? 0) * 100);
}

export const TABBY_REJECTION_TEXT: Record<string, string> = {
  not_available: "Tabby is not available for this purchase right now.",
  order_amount_too_high: "This amount is above Tabby's limit for your account.",
  order_amount_too_low: "This amount is below Tabby's minimum.",
};
