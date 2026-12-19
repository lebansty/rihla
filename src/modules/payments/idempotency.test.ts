/**
 * Payout idempotency against the real database: repeated / concurrent instructions for the same
 * trip + stage must never create a second payout, and dispatching twice must call the lender once.
 * Needs DATABASE_URL and seeded data (`npm run seed`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import type { LenderAdapter, PayoutRequest } from "./lender/types";
import { createPayoutInstruction, dispatchPayout, payoutKey } from "./service";

class CountingLender implements LenderAdapter {
  readonly name = "counting test lender";
  readonly simulated = true;
  calls: PayoutRequest[] = [];
  async requestDrawdown() {
    return { lenderLoanRef: "TEST-LN", status: "PROCESSING" as const };
  }
  async sendPayoutInstruction(input: PayoutRequest) {
    this.calls.push(input);
    await new Promise((r) => setTimeout(r, 50));
    return { lenderTxnRef: `TEST-UTR-${this.calls.length}`, status: "PROCESSING" as const };
  }
  async getPayoutStatus() {
    return { status: "PROCESSING" as const };
  }
  async getRepaymentStatus() {
    return { status: "OPEN" as const };
  }
}

const g = globalThis as unknown as { __rihlaLender?: LenderAdapter };
let tripId = "";
let driverId = "";
const lenderSpy = new CountingLender();
let previous: LenderAdapter | undefined;

beforeAll(async () => {
  const trip = await db.trip.findFirst({ where: { status: "ACCEPTED", driverId: { not: null }, payouts: { none: {} } } });
  if (!trip) throw new Error("No ACCEPTED trip without payouts in the DB — run `npm run seed` first");
  tripId = trip.id;
  driverId = trip.driverId!;
  previous = g.__rihlaLender;
  g.__rihlaLender = lenderSpy;
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { entityType: "PayoutInstruction", action: "PAYOUT_INSTRUCTION_CREATED", after: { path: ["tripId"], equals: tripId } } });
  await db.payoutInstruction.deleteMany({ where: { tripId } });
  g.__rihlaLender = previous;
  await db.$disconnect();
});

describe("payout idempotency", () => {
  const input = () => ({ tripId, drawdownId: null, driverId, stage: "FULL" as const, amountMinor: 12345, currency: "INR", countryCode: "IN", actorUserId: null });

  it("uses one key per trip", () => {
    expect(payoutKey("abc", "FULL")).toBe("trip:abc:full");
    expect(payoutKey("abd", "FULL")).not.toBe(payoutKey("abc", "FULL"));
  });

  it("creates exactly one instruction under concurrent and repeated calls", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => db.$transaction((tx) => createPayoutInstruction(tx, input()))));
    const again = await createPayoutInstruction(db, input());
    const ids = new Set([...results.map((r) => r.payout.id), again.payout.id]);
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.created).length).toBe(1);
    expect(again.created).toBe(false);
    expect(await db.payoutInstruction.count({ where: { tripId, stage: "FULL" } })).toBe(1);
  });

  it("sends the instruction to the lender only once, even if dispatched concurrently", async () => {
    const p = await db.payoutInstruction.findUniqueOrThrow({ where: { idempotencyKey: payoutKey(tripId, "FULL") } });
    await Promise.all([dispatchPayout(p.id), dispatchPayout(p.id), dispatchPayout(p.id)]);
    await dispatchPayout(p.id);
    expect(lenderSpy.calls).toHaveLength(1);
    expect(lenderSpy.calls[0].idempotencyKey).toBe(payoutKey(tripId, "FULL"));
    const after = await db.payoutInstruction.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.status).toBe("PROCESSING");
    expect(after.lenderTxnRef).toBe("TEST-UTR-1");
  });
});
