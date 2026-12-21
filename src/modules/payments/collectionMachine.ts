/** Money coming into Rihla (agency prepayment, Tabby, finance-partner disbursement). Pure, unit-tested. */
export type CollectionStatus = "CREATED" | "PROCESSING" | "AUTHORIZED" | "RECEIVED" | "REFUNDED" | "CANCELLED" | "FAILED";

export const COLLECTION_TRANSITIONS: Record<CollectionStatus, readonly CollectionStatus[]> = {
  CREATED: ["PROCESSING", "AUTHORIZED", "RECEIVED", "FAILED", "CANCELLED"],
  PROCESSING: ["RECEIVED", "FAILED"],
  // Tabby: captured → RECEIVED; closed without capture / expired → CANCELLED.
  AUTHORIZED: ["RECEIVED", "CANCELLED", "FAILED"],
  // Partial refunds keep RECEIVED (refundedMinor grows); a full refund ends in REFUNDED.
  RECEIVED: ["REFUNDED"],
  REFUNDED: [],
  CANCELLED: [],
  FAILED: [],
};

export function canMoveCollection(from: CollectionStatus, to: CollectionStatus): boolean {
  return from === to || COLLECTION_TRANSITIONS[from].includes(to);
}

export function assertCollectionTransition(from: CollectionStatus, to: CollectionStatus): void {
  if (!canMoveCollection(from, to)) throw new Error(`Collection cannot move from ${from} to ${to}`);
}

/** Money Rihla still holds from a collection. */
export function netHeld(c: { status: CollectionStatus; receivedMinor: number; refundedMinor: number }): number {
  return c.status === "RECEIVED" ? Math.max(0, c.receivedMinor - c.refundedMinor) : 0;
}

/** Map a Tabby payment status to ours. CLOSED with captures = money received; CLOSED without = cancelled. */
export function collectionStatusForTabby(s: { status: string; capturedMinor: number }): CollectionStatus {
  switch (s.status) {
    case "AUTHORIZED":
      return s.capturedMinor > 0 ? "RECEIVED" : "AUTHORIZED";
    case "CLOSED":
      return s.capturedMinor > 0 ? "RECEIVED" : "CANCELLED";
    case "REJECTED":
      return "FAILED";
    case "EXPIRED":
      return "CANCELLED";
    default:
      return "CREATED";
  }
}
