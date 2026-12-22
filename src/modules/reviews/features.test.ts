/**
 * Against the seeded database (needs `npm run seed`): a load with cargo size and delivery without a code,
 * clearing agents (visible only to the assigned driver), and reviews both ways after delivery.
 * Uses Bluewater + Rakesh so it does not collide with the money-flow test. Cleans up after itself.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loadActor, type Actor } from "@/lib/auth/actor";
import { acceptLoad, postLoad } from "@/modules/marketplace/service";
import { getTripForActor, performTripAction } from "@/modules/trips/service";
import { addClearingAgent, listClearingAgents, removeClearingAgent } from "@/modules/identity/service";
import { agencyRating, driverRating, submitReview } from "./service";

process.env.OSRM_BASE_URL = "http://127.0.0.1:9";

let agency: Actor;
let otherAgency: Actor;
let driver: Actor;
let otherDriver: Actor;
const loadIds: string[] = [];
const agentIds: string[] = [];

const base = () => ({
  pickup: { address: "Changodar Industrial Estate, Ahmedabad, Gujarat", lat: 22.9311, lng: 72.4427 },
  drop: { address: "Sachin GIDC, Surat, Gujarat", lat: 21.0866, lng: 72.8829 },
  pickupWindowStart: new Date(Date.now() + 86_400_000).toISOString(),
  pickupWindowEnd: new Date(Date.now() + 90_000_000).toISOString(),
  goodsType: "Test boxes",
  weightTonnes: 3,
  vehicleType: "T5_COVERED",
  price: 9000,
  paymentMethod: "DIRECT",
});

async function toDrop(tripId: string) {
  const now = new Date();
  await db.trip.update({ where: { id: tripId }, data: { status: "AT_DROP", arrivedPickupAt: now, pickupVerifiedAt: now, startedAt: now, arrivedDropAt: now } });
  await db.document.create({ data: { ownerType: "TRIP", ownerId: tripId, kind: "POD", storageKey: `test/pod-${tripId}-${Date.now()}`, mimeType: "image/png", size: 1, countryCode: "IN" } });
}

beforeAll(async () => {
  agency = (await loadActor("usr_demo_agency2"))!;
  otherAgency = (await loadActor("usr_demo_agency3"))!;
  driver = (await loadActor("usr_demo_drv5"))!;
  otherDriver = (await loadActor("usr_demo_drv2"))!;
  const busy = await db.trip.count({ where: { driverId: driver.driverId, status: { in: ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP"] } } });
  if (busy) throw new Error("The demo driver Rakesh has an active trip — run `npm run seed` first");
});

afterAll(async () => {
  const trips = await db.trip.findMany({ where: { loadId: { in: loadIds } }, include: { collections: true } });
  const refs = [...loadIds, ...trips.flatMap((t) => [t.id, ...t.collections.map((c) => c.id)])];
  await db.ledgerEntry.deleteMany({ where: { refId: { in: refs } } });
  await db.auditLog.deleteMany({ where: { entityId: { in: refs } } });
  await db.document.deleteMany({ where: { ownerType: "TRIP", ownerId: { in: trips.map((t) => t.id) } } });
  await db.load.deleteMany({ where: { id: { in: loadIds } } });
  await db.clearingAgent.deleteMany({ where: { id: { in: agentIds } } });
  await db.$disconnect();
});

describe("load options: cargo size and delivery without a code", () => {
  it("stores the optional cargo size and the delivery choice", async () => {
    const res = await postLoad(agency, { ...base(), lengthM: 4.2, widthM: 2, heightM: 1.5, pieces: 24, deliveryOtpRequired: false });
    loadIds.push(res.loadId);
    const load = await db.load.findUniqueOrThrow({ where: { id: res.loadId } });
    expect(load).toMatchObject({ lengthM: 4.2, widthM: 2, heightM: 1.5, pieces: 24, deliveryOtpRequired: false });
  });

  it("defaults to delivery with a code and no size", async () => {
    const res = await postLoad(agency, base());
    loadIds.push(res.loadId);
    const load = await db.load.findUniqueOrThrow({ where: { id: res.loadId } });
    expect(load).toMatchObject({ lengthM: null, pieces: null, deliveryOtpRequired: true });
  });

  it("rejects impossible sizes", async () => {
    await expect(postLoad(agency, { ...base(), lengthM: 45 })).rejects.toThrow();
    await expect(postLoad(agency, { ...base(), pieces: 2.5 })).rejects.toThrow();
  });

  it("hides clearing agents from drivers who are only browsing an open load", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId: loadIds[0] } });
    const seen = await getTripForActor(otherDriver, trip.id);
    expect(seen.load.agency.clearingAgents).toHaveLength(0);
    expect((await getTripForActor(agency, trip.id)).load.agency.clearingAgents.length).toBeGreaterThan(0);
  });

  it("completes delivery with only the POD photo when no code is needed, and the assigned driver sees the clearing agents", async () => {
    const accepted = await acceptLoad(driver, loadIds[0]);
    const mine = await getTripForActor(driver, accepted.id);
    expect(mine.load.agency.clearingAgents.length).toBeGreaterThan(0);
    await expect(submitReview(agency, accepted.id, { rating: 5 })).rejects.toMatchObject({ status: 400 });
    await toDrop(accepted.id);
    const t = await performTripAction(driver, accepted.id, { action: "VERIFY_DELIVERY" });
    expect(t.status).toBe("DELIVERED");
  });

  it("still requires the code when the agency asked for one", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId: loadIds[1] } });
    await db.trip.update({ where: { id: trip.id }, data: { driverId: otherDriver.driverId, acceptedAt: new Date() } });
    await toDrop(trip.id);
    await expect(performTripAction(otherDriver, trip.id, { action: "VERIFY_DELIVERY" })).rejects.toMatchObject({ code: "OTP_REQUIRED" });
    await expect(performTripAction(otherDriver, trip.id, { action: "VERIFY_DELIVERY", otp: trip.deliveryOtp === "1111" ? "2222" : "1111" })).rejects.toMatchObject({ code: "OTP_INVALID" });
    const t = await performTripAction(otherDriver, trip.id, { action: "VERIFY_DELIVERY", otp: trip.deliveryOtp });
    expect(t.status).toBe("DELIVERED");
  });
});

describe("reviews", () => {
  it("lets each side review once delivered, and edit it", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId: loadIds[0] } });
    const before = await driverRating(driver.driverId!);
    await submitReview(agency, trip.id, { rating: 2, comment: "Late" });
    const r = await submitReview(agency, trip.id, { rating: 5, comment: "  Careful driver  " });
    expect(r).toMatchObject({ authorRole: "AGENCY", rating: 5, comment: "Careful driver", driverId: driver.driverId, orgId: agency.orgId });
    expect(await db.review.count({ where: { tripId: trip.id, authorRole: "AGENCY" } })).toBe(1);
    const after = await driverRating(driver.driverId!);
    expect(after.count).toBe(before.count + 1);

    const orgBefore = await agencyRating(agency.orgId!);
    await submitReview(driver, trip.id, { rating: 4 });
    expect((await agencyRating(agency.orgId!)).count).toBe(orgBefore.count + 1);
  });

  it("refuses strangers and bad ratings", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId: loadIds[0] } });
    await expect(submitReview(otherAgency, trip.id, { rating: 5 })).rejects.toMatchObject({ status: 403 });
    await expect(submitReview(otherDriver, trip.id, { rating: 5 })).rejects.toMatchObject({ status: 403 });
    await expect(submitReview(agency, trip.id, { rating: 7 })).rejects.toThrow();
  });
});

describe("clearing agents", () => {
  it("adds, refuses duplicates, and removes only the agency's own", async () => {
    const a = await addClearingAgent(agency, { name: "Test Clearing", phone: "+91 22 0000 9999" });
    agentIds.push(a.id);
    expect(a.phone).toBe("+912200009999");
    await expect(addClearingAgent(agency, { phone: "+912200009999" })).rejects.toMatchObject({ status: 409 });
    await expect(addClearingAgent(agency, { phone: "12" })).rejects.toThrow();
    await expect(removeClearingAgent(otherAgency, a.id)).rejects.toMatchObject({ status: 404 });
    await expect(addClearingAgent(driver, { phone: "+912200009998" })).rejects.toMatchObject({ status: 403 });
    await removeClearingAgent(agency, a.id);
    expect((await listClearingAgents(agency.orgId!)).some((x) => x.id === a.id)).toBe(false);
  });
});
