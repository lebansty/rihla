/**
 * Mobile app JSON views against the seeded database (needs `npm run seed`): role checks, ownership, and the rule
 * that a driver never receives the pickup / delivery codes.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loadActor, type Actor } from "@/lib/auth/actor";
import { signSession, verifySession } from "@/lib/auth/jwt";
import { agencyHomeView, agencyLoadView, driverHomeView, driverLoadsView, driverTripsView, tripView } from "./views";

let driver: Actor;
let agency: Actor;
let otherAgency: Actor;
let tripId = "";
let loadId = "";

beforeAll(async () => {
  driver = (await loadActor("usr_demo_driver"))!;
  agency = (await loadActor("usr_demo_agency"))!;
  otherAgency = (await loadActor("usr_demo_agency3"))!;
  const trip = await db.trip.findFirstOrThrow({ where: { driverId: driver.driverId, load: { agencyOrgId: agency.orgId! } } });
  tripId = trip.id;
  loadId = trip.loadId;
});

describe("mobile views", () => {
  it("never sends the pickup or delivery code to the driver", async () => {
    const { trip } = await tripView(driver, tripId);
    expect(trip).not.toHaveProperty("pickupOtp");
    expect(trip).not.toHaveProperty("deliveryOtp");
    const { trips } = await driverTripsView(driver);
    expect(trips.length).toBeGreaterThan(0);
    for (const t of trips) expect(t).not.toHaveProperty("pickupOtp");
  });

  it("lets the agency see the codes for its own load", async () => {
    const { trip } = await tripView(agency, tripId);
    expect(trip).toHaveProperty("pickupOtp");
    const view = await agencyLoadView(agency, loadId);
    expect(view.trip.id).toBe(tripId);
  });

  it("refuses another agency's load", async () => {
    await expect(agencyLoadView(otherAgency, loadId)).rejects.toMatchObject({ status: 403 });
    await expect(tripView(otherAgency, tripId)).rejects.toMatchObject({ status: 403 });
  });

  it("keeps each role to its own screens", async () => {
    await expect(agencyHomeView(driver)).rejects.toMatchObject({ status: 403 });
    await expect(driverHomeView(agency)).rejects.toMatchObject({ status: 403 });
    await expect(driverLoadsView(agency)).rejects.toMatchObject({ status: 403 });
  });

  it("shows the driver only loads their vehicle can carry", async () => {
    const view = await driverLoadsView(driver);
    for (const l of view.loads) expect(l.weightTonnes).toBeLessThanOrEqual(view.vehicle.capacityTonnes ?? 0);
  });
});

describe("app session token", () => {
  it("round-trips a signed token and rejects a forged one", async () => {
    const token = await signSession({ uid: "usr_demo_driver", role: "DRIVER" });
    expect(await verifySession(token)).toEqual({ uid: "usr_demo_driver", role: "DRIVER" });
    expect(await verifySession(token.slice(0, -2) + "xx")).toBeNull();
    expect(await verifySession("not-a-token")).toBeNull();
  });
});
