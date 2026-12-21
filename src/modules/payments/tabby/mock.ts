import "server-only";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { TabbyError, type TabbyClient, type TabbyPayment, type TabbySession, type TabbySessionInput, type TabbyStatus } from "./types";

/**
 * Built-in mock of a BNPL checkout so the Tabby flow can be tested without Tabby test keys.
 * State lives on the Collection row (providerStatus; captured/refunded amounts come from receivedMinor/refundedMinor).
 * The "hosted payment page" is our own /mock-bnpl/<collectionId> page, clearly labelled as a mock.
 * Mirrors Tabby's sandbox outcomes: approve → AUTHORIZED, reject → REJECTED, back to store → EXPIRED.
 */
export const MOCK_PREFIX = "mock_";

export class TabbyMockClient implements TabbyClient {
  readonly mode = "mock" as const;

  async createSession(input: TabbySessionInput): Promise<TabbySession> {
    // Same pre-scoring outcome as Tabby's sandbox test phone +971500000002.
    if (input.buyer.phone.endsWith("500000002")) return { status: "rejected", paymentId: null, webUrl: null, rejectionReason: "not_available" };
    const id = `${MOCK_PREFIX}${input.referenceId}`;
    await db.collection.update({ where: { id: input.referenceId }, data: { providerStatus: "CREATED" } });
    return { status: "created", paymentId: id, webUrl: `${config().APP_URL.replace(/\/$/, "")}/mock-bnpl/${input.referenceId}`, rejectionReason: null };
  }

  private async row(paymentId: string) {
    const c = await db.collection.findUnique({ where: { id: paymentId.replace(MOCK_PREFIX, "") } });
    if (!c) throw new TabbyError("no such payment", 404);
    return c;
  }

  private view(c: { id: string; providerStatus: string | null; amountMinor: number; currency: string; receivedMinor: number; refundedMinor: number }, over: Partial<TabbyPayment> = {}): TabbyPayment {
    return {
      id: `${MOCK_PREFIX}${c.id}`,
      status: (c.providerStatus ?? "CREATED") as TabbyStatus,
      amountMinor: c.amountMinor,
      currency: c.currency,
      capturedMinor: c.receivedMinor,
      refundedMinor: c.refundedMinor,
      referenceId: c.id,
      isTest: true,
      ...over,
    };
  }

  async getPayment(paymentId: string) {
    return this.view(await this.row(paymentId));
  }

  async capture(paymentId: string, amountMinor: number) {
    const c = await this.row(paymentId);
    if (c.receivedMinor > 0) return this.view(c); // idempotent repeat
    if (c.providerStatus !== "AUTHORIZED") throw new TabbyError("only AUTHORIZED payments can be captured", 400);
    const full = amountMinor >= c.amountMinor;
    if (full) await db.collection.update({ where: { id: c.id }, data: { providerStatus: "CLOSED" } });
    return this.view(c, { capturedMinor: amountMinor, status: full ? "CLOSED" : "AUTHORIZED" });
  }

  async close(paymentId: string) {
    const c = await this.row(paymentId);
    if (c.providerStatus === "CLOSED") throw new TabbyError("already closed", 400);
    await db.collection.update({ where: { id: c.id }, data: { providerStatus: "CLOSED" } });
    return this.view(c, { status: "CLOSED" });
  }

  async refund(paymentId: string, amountMinor: number) {
    const c = await this.row(paymentId);
    if (c.providerStatus !== "CLOSED") throw new TabbyError("can not refund payment that has no captures and not closed", 400);
    return this.view(c, { refundedMinor: c.refundedMinor + amountMinor });
  }
}

/** The mock checkout page's buttons. */
export async function mockDecide(collectionId: string, decision: "approve" | "reject" | "cancel"): Promise<void> {
  const c = await db.collection.findUnique({ where: { id: collectionId } });
  if (!c || c.source !== "TABBY" || c.providerStatus !== "CREATED") return;
  const next = decision === "approve" ? "AUTHORIZED" : decision === "reject" ? "REJECTED" : "EXPIRED";
  await db.collection.update({ where: { id: c.id }, data: { providerStatus: next } });
}
