export type TripStatus =
  | "AWAITING_PAYMENT"
  | "POSTED"
  | "ACCEPTED"
  | "AT_PICKUP"
  | "IN_TRANSIT"
  | "AT_DROP"
  | "DELIVERED"
  | "POD_VERIFIED"
  | "CLOSED"
  | "CANCELLED"
  | "DISPUTED";

/** Allowed load/trip transitions. Anything not listed is rejected by the server. */
export const TRIP_TRANSITIONS: Record<TripStatus, readonly TripStatus[]> = {
  // Tabby checkout not completed: the load is hidden from drivers until the payment is authorized.
  AWAITING_PAYMENT: ["POSTED", "CANCELLED"],
  POSTED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["AT_PICKUP", "CANCELLED"],
  AT_PICKUP: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["AT_DROP"],
  AT_DROP: ["DELIVERED"],
  DELIVERED: ["POD_VERIFIED", "DISPUTED"],
  DISPUTED: ["POD_VERIFIED"],
  POD_VERIFIED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export function canTransitionTrip(from: TripStatus, to: TripStatus): boolean {
  return TRIP_TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(
    public entity: string,
    public from: string,
    public to: string,
  ) {
    super(`${entity} cannot move from ${from} to ${to}`);
  }
}

export function assertTripTransition(from: TripStatus, to: TripStatus): void {
  if (!canTransitionTrip(from, to)) throw new InvalidTransitionError("Trip", from, to);
}

export const ACTIVE_TRIP_STATUSES: TripStatus[] = ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP"];
export const MOVING_STATUSES: TripStatus[] = ["AT_PICKUP", "IN_TRANSIT", "AT_DROP"];
export const DONE_STATUSES: TripStatus[] = ["DELIVERED", "POD_VERIFIED", "CLOSED"];

export const TRIP_TIMELINE: TripStatus[] = [
  "POSTED",
  "ACCEPTED",
  "AT_PICKUP",
  "IN_TRANSIT",
  "AT_DROP",
  "DELIVERED",
  "POD_VERIFIED",
  "CLOSED",
];
