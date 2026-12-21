import { describe, expect, it } from "vitest";
import { canMoveCollection, collectionStatusForTabby, COLLECTION_TRANSITIONS, netHeld, type CollectionStatus } from "./collectionMachine";

const ALL = Object.keys(COLLECTION_TRANSITIONS) as CollectionStatus[];

describe("collection state machine", () => {
  it("treats REFUNDED, CANCELLED and FAILED as terminal", () => {
    for (const end of ["REFUNDED", "CANCELLED", "FAILED"] as const) for (const s of ALL) if (s !== end) expect(canMoveCollection(end, s), `${end}->${s}`).toBe(false);
  });

  it("never un-receives money except by refunding it", () => {
    for (const s of ALL) expect(canMoveCollection("RECEIVED", s), s).toBe(s === "RECEIVED" || s === "REFUNDED");
  });

  it("lets a Tabby authorization be captured or closed", () => {
    expect(canMoveCollection("AUTHORIZED", "RECEIVED")).toBe(true);
    expect(canMoveCollection("AUTHORIZED", "CANCELLED")).toBe(true);
    expect(canMoveCollection("AUTHORIZED", "PROCESSING")).toBe(false);
  });

  it("counts only received, unrefunded money as held", () => {
    expect(netHeld({ status: "RECEIVED", receivedMinor: 10000, refundedMinor: 2500 })).toBe(7500);
    expect(netHeld({ status: "AUTHORIZED", receivedMinor: 0, refundedMinor: 0 })).toBe(0);
    expect(netHeld({ status: "REFUNDED", receivedMinor: 10000, refundedMinor: 10000 })).toBe(0);
  });

  it("maps Tabby statuses (case of captures matters for CLOSED)", () => {
    expect(collectionStatusForTabby({ status: "AUTHORIZED", capturedMinor: 0 })).toBe("AUTHORIZED");
    expect(collectionStatusForTabby({ status: "CLOSED", capturedMinor: 150000 })).toBe("RECEIVED");
    expect(collectionStatusForTabby({ status: "CLOSED", capturedMinor: 0 })).toBe("CANCELLED");
    expect(collectionStatusForTabby({ status: "REJECTED", capturedMinor: 0 })).toBe("FAILED");
    expect(collectionStatusForTabby({ status: "EXPIRED", capturedMinor: 0 })).toBe("CANCELLED");
  });
});
