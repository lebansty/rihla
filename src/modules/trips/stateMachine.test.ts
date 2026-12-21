import { describe, expect, it } from "vitest";
import { assertTripTransition, canTransitionTrip, InvalidTransitionError, TRIP_TRANSITIONS, type TripStatus } from "./stateMachine";

const ALL = Object.keys(TRIP_TRANSITIONS) as TripStatus[];

describe("trip state machine", () => {
  it("follows the happy path", () => {
    const path: TripStatus[] = ["POSTED", "ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP", "DELIVERED", "POD_VERIFIED", "CLOSED"];
    for (let i = 0; i < path.length - 1; i++) expect(canTransitionTrip(path[i], path[i + 1])).toBe(true);
  });

  it("allows cancellation only before IN_TRANSIT", () => {
    for (const s of ALL) {
      const expected = ["AWAITING_PAYMENT", "POSTED", "ACCEPTED", "AT_PICKUP"].includes(s);
      expect(canTransitionTrip(s, "CANCELLED"), s).toBe(expected);
    }
  });

  it("allows a dispute only from DELIVERED, and resolving it to POD_VERIFIED", () => {
    for (const s of ALL) expect(canTransitionTrip(s, "DISPUTED"), s).toBe(s === "DELIVERED");
    expect(canTransitionTrip("DISPUTED", "POD_VERIFIED")).toBe(true);
    expect(canTransitionTrip("DISPUTED", "CLOSED")).toBe(false);
  });

  it("only lets a load awaiting Tabby payment be posted or cancelled", () => {
    for (const s of ALL) expect(canTransitionTrip("AWAITING_PAYMENT", s), s).toBe(s === "POSTED" || s === "CANCELLED");
    for (const s of ALL) if (s !== "AWAITING_PAYMENT") expect(canTransitionTrip(s, "AWAITING_PAYMENT"), s).toBe(false);
  });

  it("rejects skipping steps and going backwards", () => {
    expect(canTransitionTrip("POSTED", "IN_TRANSIT")).toBe(false);
    expect(canTransitionTrip("ACCEPTED", "DELIVERED")).toBe(false);
    expect(canTransitionTrip("DELIVERED", "IN_TRANSIT")).toBe(false);
    expect(canTransitionTrip("IN_TRANSIT", "CANCELLED")).toBe(false);
  });

  it("treats CLOSED and CANCELLED as terminal", () => {
    for (const s of ALL) {
      expect(canTransitionTrip("CLOSED", s)).toBe(false);
      expect(canTransitionTrip("CANCELLED", s)).toBe(false);
    }
  });

  it("throws a typed error on an invalid transition", () => {
    expect(() => assertTripTransition("POSTED", "CLOSED")).toThrow(InvalidTransitionError);
    expect(() => assertTripTransition("POSTED", "ACCEPTED")).not.toThrow();
  });
});
