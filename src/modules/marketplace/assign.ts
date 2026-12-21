import "server-only";
import type { Driver, Load, Trip } from "@prisma/client";
import type { Db } from "@/lib/db";
import { AppError, badRequest, conflict } from "@/lib/http";
import { formatMoney } from "@/lib/money";
import { createDrawdown, dispatchDrawdown } from "@/modules/credit/service";
import { captureTabby, closeTabby, heldForLoad, refundLoadMoney } from "@/modules/payments/collections";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { hasActiveTrip, recordTripEvent, transitionTrip } from "@/modules/trips/service";
import { notify } from "@/modules/notifications/service";

/** Checks shared by "accept at posted price" and bidding. */
export function assertDriverCanTake(driver: Driver, load: Pick<Load, "vehicleType" | "countryCode">): void {
  if (!driver.vehicleType) throw badRequest("Your vehicle type is not set — contact Rihla.");
  if (driver.vehicleType !== load.vehicleType) throw badRequest(`This load needs a ${vehicleLabel(load.vehicleType)}. Your vehicle is a ${vehicleLabel(driver.vehicleType)}.`, "VEHICLE_MISMATCH");
  if (driver.countryCode !== load.countryCode) throw badRequest("This load is in another country.");
  if (!driver.available) throw badRequest("Turn on 'Available for loads' first.");
}

/**
 * Give a POSTED load to a driver at an agreed price (instant accept or awarded bid). Inside the caller's transaction.
 * Money: Pay Later → loan request for the agreed price; Direct → refund any excess the agency prepaid;
 * Tabby → capture the agreed price after commit (and release any other authorization).
 * Returns work to run after the transaction commits.
 */
export async function assignDriver(
  tx: Db,
  input: {
    load: Load;
    trip: Trip;
    driver: Driver;
    priceMinor: number;
    actorUserId: string;
    via: "ACCEPT" | "BID";
    bidId?: string;
    /** Tabby: the authorization to capture (defaults to the posting checkout). */
    tabbyCollectionId?: string;
  },
): Promise<{ trip: Trip; afterCommit: Array<() => Promise<void>> }> {
  const { load, driver, priceMinor } = input;
  const afterCommit: Array<() => Promise<void>> = [];
  if (input.trip.status !== "POSTED") throw new AppError(409, "Sorry, this load was just taken by another driver.", "TAKEN");
  if (await hasActiveTrip(tx, driver.id)) throw badRequest(input.via === "BID" ? `${driver.name} is on another trip right now. Choose another bid.` : "Finish your current trip before accepting another load.");

  const price = formatMoney(priceMinor, load.currency);
  const t = await transitionTrip(tx, input.trip, "ACCEPTED", input.actorUserId, {
    note: input.via === "BID" ? `Bid of ${price} by ${driver.name} (${driver.vehicleNumber}) awarded` : `Accepted by ${driver.name} (${driver.vehicleNumber}) at ${price}`,
    patch: { driverId: driver.id, priceMinor },
  });
  const { closeBidsForLoad } = await import("./bids");
  await closeBidsForLoad(tx, load.id, input.bidId ?? null, input.via === "BID" ? "The agency chose another bid" : "Another driver accepted the load");

  if (load.paymentMethod === "PAY_LATER" && load.tenorDays) {
    const dd = await createDrawdown(tx, { tripId: t.id, orgId: load.agencyOrgId, principalMinor: priceMinor, currency: load.currency, tenorDays: load.tenorDays, countryCode: load.countryCode, actorUserId: input.actorUserId });
    await recordTripEvent(tx, { tripId: t.id, type: "FINANCE_REQUESTED", note: `Loan request for ${price} sent to Demo Finance Partner`, actorUserId: input.actorUserId });
    afterCommit.push(() => dispatchDrawdown(dd.id));
  } else if (load.paymentMethod === "DIRECT") {
    const held = await heldForLoad(tx, load.id);
    if (held < priceMinor) throw conflict("The agency's payment to Rihla doesn't cover this price yet.");
    if (held > priceMinor) await refundLoadMoney(tx, { loadId: load.id, amountMinor: held - priceMinor, reason: "Agreed price is lower than the posted price", actorUserId: input.actorUserId });
  } else if (load.paymentMethod === "TABBY") {
    const auths = await tx.collection.findMany({ where: { loadId: load.id, source: "TABBY", status: "AUTHORIZED" }, orderBy: { createdAt: "desc" } });
    const target = auths.find((c) => (input.tabbyCollectionId ? c.id === input.tabbyCollectionId : c.purpose === "POSTING"));
    if (!target) throw conflict("The Tabby payment for this load is not authorized.");
    if (target.amountMinor < priceMinor) throw conflict("The Tabby payment doesn't cover this price.");
    afterCommit.push(() => captureTabby(target.id, priceMinor));
    for (const other of auths) if (other.id !== target.id) afterCommit.push(() => closeTabby(other.id, "Replaced by the payment for the awarded bid"));
  }

  notify({ orgId: load.agencyOrgId }, "Driver assigned", `${driver.name} will carry your load for ${price}`);
  notify({ driverId: driver.id }, input.via === "BID" ? "Bid won" : "Load accepted", `${price} · pickup ${load.pickupAddress.split(",")[0]}`);
  return { trip: t, afterCommit };
}

export async function runAfterCommit(fns: Array<() => Promise<void>>): Promise<void> {
  for (const fn of fns) await fn().catch((e) => console.error("[marketplace] after-commit step failed; the worker will retry", e));
}
