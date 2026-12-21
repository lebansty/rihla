/**
 * End-to-end money flow against the real database (needs `npm run seed`), with no HTTP:
 * a "Pay Rihla now" (Direct) load → a driver bids lower → the agency awards the bid → the difference is refunded →
 * delivery is confirmed → Rihla pays the driver exactly the agreed price (no commission). No payout may exist before
 * delivery, and every ledger transaction must balance. Cleans up after itself.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { Actor } from "@/lib/auth/actor";
import { postLoad } from "@/modules/marketplace/service";
import { awardBid, placeBid } from "@/modules/marketplace/bids";
import { performTripAction } from "@/modules/trips/service";
import { completePayout, dispatchPayout } from "./service";
import { heldForLoad } from "./collections";
import { handleTabbyWebhook } from "./collections";

// Routing must not depend on the network in tests: an unreachable OSRM makes getRoute use its straight-line fallback.
process.env.OSRM_BASE_URL = "http://127.0.0.1:9";
process.env.TABBY_WEBHOOK_SECRET = "test-webhook-secret-123";

let agency: Actor;
let driver: Actor;
let loadId = "";

async function actorFor(userId: string): Promise<Actor> {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { memberships: { include: { org: true } }, driver: true } });
  const org = u.memberships[0]?.org ?? null;
  return {
    userId: u.id,
    role: u.role,
    name: u.name,
    phone: u.phone,
    timezone: "Asia/Kolkata",
    language: "en",
    countryCode: u.countryCode,
    orgId: org?.id ?? null,
    orgName: org?.name ?? null,
    driverId: u.driver?.id ?? null,
    verificationStatus: (org?.verificationStatus ?? u.driver?.verificationStatus ?? "VERIFIED") as Actor["verificationStatus"],
  };
}

async function ledgerFor(refIds: string[]) {
  return db.ledgerEntry.findMany({ where: { refId: { in: refIds } } });
}

beforeAll(async () => {
  agency = await actorFor("usr_demo_agency");
  driver = await actorFor("usr_demo_driver");
  const busy = await db.trip.count({ where: { driverId: driver.driverId, status: { in: ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP", "DELIVERED"] } } });
  if (busy) throw new Error("The demo driver has an active trip — run `npm run seed` first");
});

afterAll(async () => {
  if (loadId) {
    const trip = await db.trip.findUnique({ where: { loadId }, include: { collections: true, payouts: true } });
    const refs = [loadId, ...(trip ? [trip.id, ...trip.collections.map((c) => c.id), ...trip.payouts.map((p) => p.id)] : [])];
    await db.ledgerEntry.deleteMany({ where: { refId: { in: refs } } });
    await db.auditLog.deleteMany({ where: { entityId: { in: refs } } });
    await db.load.delete({ where: { id: loadId } });
  }
  await db.$disconnect();
});

describe("Rihla-collected money flow (Direct + bidding)", () => {
  it("collects the freight from the agency when the load is posted", async () => {
    const res = await postLoad(agency, {
      pickup: { address: "Bhiwandi Logistics Park, Mumbai, Maharashtra", lat: 19.2967, lng: 73.0631 },
      drop: { address: "Chakan Industrial Area, Pune, Maharashtra", lat: 18.7603, lng: 73.8636 },
      pickupWindowStart: new Date(Date.now() + 86_400_000).toISOString(),
      pickupWindowEnd: new Date(Date.now() + 90_000_000).toISOString(),
      goodsType: "Test cartons",
      weightTonnes: 5,
      vehicleType: "T10_OPEN",
      price: 20000,
      paymentMethod: "DIRECT",
    });
    loadId = res.loadId;
    const cols = await db.collection.findMany({ where: { loadId } });
    expect(cols).toHaveLength(1);
    expect(cols[0]).toMatchObject({ source: "AGENCY_DIRECT", status: "RECEIVED", amountMinor: 2_000_000, receivedMinor: 2_000_000 });
    expect(await heldForLoad(db, loadId)).toBe(2_000_000);
  });

  it("awards a lower bid and refunds the difference to the agency", async () => {
    const bid = await placeBid(driver, loadId, { amount: 18000, note: "Can load tonight" });
    expect(bid.status).toBe("ACTIVE");
    const res = await awardBid(agency, loadId, bid.id, {});
    expect(res.status).toBe("AWARDED");
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId } });
    expect(trip.status).toBe("ACCEPTED");
    expect(trip.driverId).toBe(driver.driverId);
    expect(trip.priceMinor).toBe(1_800_000);
    expect(await heldForLoad(db, loadId)).toBe(1_800_000);
    expect((await db.bid.findUniqueOrThrow({ where: { id: bid.id } })).status).toBe("AWARDED");
  });

  it("creates no payout before delivery is confirmed", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId } });
    expect(await db.payoutInstruction.count({ where: { tripId: trip.id } })).toBe(0);
  });

  it("pays the driver exactly the agreed price after delivery, and the ledger balances", async () => {
    const trip = await db.trip.findUniqueOrThrow({ where: { loadId } });
    const now = new Date();
    await db.trip.update({ where: { id: trip.id }, data: { status: "DELIVERED", arrivedPickupAt: now, pickupVerifiedAt: now, startedAt: now, arrivedDropAt: now, deliveredAt: now } });
    await performTripAction(agency, trip.id, { action: "CONFIRM_DELIVERY" });

    const payouts = await db.payoutInstruction.findMany({ where: { tripId: trip.id } });
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({ stage: "FULL", amountMinor: 1_800_000, driverId: driver.driverId });
    await dispatchPayout(payouts[0].id);
    const paid = await completePayout(payouts[0].id, null);
    expect(paid.status).toBe("PAID");
    expect(paid.lenderTxnRef).toMatch(/^RIH-UTR-/);

    const cols = await db.collection.findMany({ where: { loadId } });
    const entries = await ledgerFor([loadId, trip.id, ...cols.map((c) => c.id), payouts[0].id]);
    const byTxn = new Map<string, number>();
    for (const e of entries) byTxn.set(e.txnId, (byTxn.get(e.txnId) ?? 0) + e.debitMinor - e.creditMinor);
    for (const sum of byTxn.values()) expect(sum).toBe(0);
    const bal = (acct: string) => entries.filter((e) => e.account === acct).reduce((s, e) => s + e.debitMinor - e.creditMinor, 0);
    expect(bal(`AGENCY_PREPAYMENT:${loadId}`)).toBe(0); // fully used: 18,000 to the driver + 2,000 refunded
    expect(bal("RIHLA_FUNDS_HELD")).toBe(0); // Rihla keeps nothing: no commission
    expect(bal(`DRIVER_PAYABLE:${trip.id}`)).toBe(0);
  });
});

describe("Tabby webhook", () => {
  it("rejects a wrong or missing X-Auth-Key and unknown payments", async () => {
    expect(await handleTabbyWebhook(null, { id: "x" })).toBe(401);
    expect(await handleTabbyWebhook("wrong-secret", { id: "x" })).toBe(401);
    expect(await handleTabbyWebhook("test-webhook-secret-123", {})).toBe(400);
    expect(await handleTabbyWebhook("test-webhook-secret-123", { id: "no-such-payment" })).toBe(404);
  });
});
