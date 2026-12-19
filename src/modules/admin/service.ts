import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { writeAudit } from "@/lib/audit";
import { badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { convertForReporting, type Currency } from "@/lib/money";
import { listDocuments, markOwnerDocumentsVerified } from "@/modules/documents/service";
import { seedDemo } from "./seed";

export async function verificationQueue() {
  const [orgs, drivers] = await Promise.all([
    db.organization.findMany({ where: { type: "AGENCY", verificationStatus: "PENDING" }, orderBy: { createdAt: "asc" }, include: { memberships: { include: { user: { select: { phone: true, name: true } } } } } }),
    db.driver.findMany({ where: { verificationStatus: "PENDING" }, orderBy: { createdAt: "asc" }, include: { user: { select: { phone: true } } } }),
  ]);
  const withDocs = async <T extends { id: string }>(items: T[], ownerType: "ORGANIZATION" | "DRIVER") =>
    Promise.all(items.map(async (i) => ({ ...i, documents: await listDocuments(ownerType, i.id) })));
  return { agencies: await withDocs(orgs, "ORGANIZATION"), drivers: await withDocs(drivers, "DRIVER") };
}

export const verificationDecisionSchema = z.object({
  subject: z.enum(["AGENCY", "DRIVER"]),
  id: z.string().min(1),
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(300).optional(),
});

export async function decideVerification(actor: Actor, raw: unknown): Promise<void> {
  if (actor.role !== "ADMIN") throw forbidden();
  const input = verificationDecisionSchema.parse(raw);
  if (input.decision === "REJECT" && (!input.reason || input.reason.length < 3)) throw badRequest("Give a reason for the rejection");
  const status = input.decision === "APPROVE" ? "VERIFIED" : "REJECTED";
  await db.$transaction(async (tx) => {
    if (input.subject === "AGENCY") {
      const before = await tx.organization.findUnique({ where: { id: input.id } });
      if (!before) throw notFound();
      const after = await tx.organization.update({
        where: { id: input.id },
        data: { verificationStatus: status, verifiedAt: status === "VERIFIED" ? new Date() : null, rejectionReason: status === "REJECTED" ? input.reason : null },
      });
      if (status === "VERIFIED") await markOwnerDocumentsVerified(tx, "ORGANIZATION", input.id);
      await writeAudit(tx, { actorUserId: actor.userId, action: `AGENCY_${status}`, entityType: "Organization", entityId: input.id, before: { verificationStatus: before.verificationStatus }, after: { verificationStatus: after.verificationStatus, reason: input.reason } });
    } else {
      const before = await tx.driver.findUnique({ where: { id: input.id } });
      if (!before) throw notFound();
      const after = await tx.driver.update({
        where: { id: input.id },
        data: { verificationStatus: status, verifiedAt: status === "VERIFIED" ? new Date() : null, rejectionReason: status === "REJECTED" ? input.reason : null },
      });
      if (status === "VERIFIED") await markOwnerDocumentsVerified(tx, "DRIVER", input.id);
      await writeAudit(tx, { actorUserId: actor.userId, action: `DRIVER_${status}`, entityType: "Driver", entityId: input.id, before: { verificationStatus: before.verificationStatus }, after: { verificationStatus: after.verificationStatus, reason: input.reason } });
    }
  });
}

export async function agenciesWithCredit() {
  return db.organization.findMany({ where: { type: "AGENCY" }, orderBy: { name: "asc" }, include: { creditLine: true } });
}

export async function resetDemo(actor: Actor): Promise<{ trips: number }> {
  if (actor.role !== "ADMIN") throw forbidden();
  if (!config().DEMO_MODE) throw forbidden("Reset is only available in demo mode");
  return seedDemo(db);
}

export async function auditFor(entityType: string, entityId: string) {
  return db.auditLog.findMany({ where: { entityType, entityId }, orderBy: { createdAt: "asc" } });
}

// ---------------------------------------------------------------- investor metrics

export interface InvestorMetrics {
  currency: Currency;
  totalTrips: number;
  completedTrips: number;
  gmvMinor: number;
  payLaterVolumeMinor: number;
  payLaterShare: number;
  creditOutstandingMinor: number;
  onTimeRepaymentRate: number | null;
  avgDeliveryToPayoutHours: number | null;
  activeTrucks: number;
  verifiedAgencies: number;
  verifiedDrivers: number;
  tripsPerWeek: { week: string; trips: number; payLater: number }[];
  corridors: { name: string; trips: number }[];
}

export async function investorMetrics(): Promise<InvestorMetrics> {
  const c = config();
  const reportCcy = c.DEFAULT_CURRENCY;
  const fx = { AED: c.FX_AED_TO_INR, SAR: c.FX_SAR_TO_INR, INR: 1 };
  const conv = (minor: number, ccy: string) => convertForReporting(minor, ccy, reportCcy, fx);

  const trips = await db.trip.findMany({
    where: { status: { notIn: ["POSTED", "CANCELLED"] } },
    select: { status: true, acceptedAt: true, createdAt: true, deliveredAt: true, driverId: true, load: { select: { priceMinor: true, currency: true, paymentMethod: true, pickupAddress: true, dropAddress: true } }, payouts: { select: { stage: true, paidAt: true } } },
  });
  const drawdowns = await db.drawdown.findMany({ where: { status: { notIn: ["REJECTED", "CANCELLED", "REQUESTED"] } }, select: { status: true, principalMinor: true, feeMinor: true, currency: true, dueDate: true, repaidAt: true } });

  const completed = trips.filter((t) => ["DELIVERED", "POD_VERIFIED", "CLOSED"].includes(t.status));
  const gmv = trips.reduce((s, t) => s + conv(t.load.priceMinor, t.load.currency), 0);
  const payLaterVolume = drawdowns.reduce((s, d) => s + conv(d.principalMinor, d.currency), 0);
  const outstanding = drawdowns.filter((d) => d.status !== "REPAID").reduce((s, d) => s + conv(d.principalMinor + d.feeMinor, d.currency), 0);
  const settled = drawdowns.filter((d) => d.status === "REPAID" || d.status === "OVERDUE");
  const onTime = settled.filter((d) => d.status === "REPAID" && d.repaidAt && d.dueDate && d.repaidAt <= d.dueDate).length;

  const payoutLags: number[] = [];
  for (const t of trips) {
    const bal = t.payouts.find((p) => p.stage === "FULL" && p.paidAt);
    if (bal?.paidAt && t.deliveredAt) payoutLags.push((bal.paidAt.getTime() - t.deliveredAt.getTime()) / 3_600_000);
  }

  const activeTrucks = new Set(trips.filter((t) => ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP"].includes(t.status)).map((t) => t.driverId)).size;

  // trips per week, last 8 weeks (by acceptance date)
  const weekMs = 7 * 86_400_000;
  const now = Date.now();
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = now - (8 - i) * weekMs;
    const label = new Date(start).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return { start, end: start + weekMs, week: label, trips: 0, payLater: 0 };
  });
  for (const t of trips) {
    const at = (t.acceptedAt ?? t.createdAt).getTime();
    const w = weeks.find((x) => at >= x.start && at < x.end);
    if (w) {
      w.trips++;
      if (t.load.paymentMethod === "PAY_LATER") w.payLater++;
    }
  }

  const corridorCounts = new Map<string, number>();
  for (const t of trips) {
    const city = (a: string) => a.split(",").slice(-2, -1)[0]?.trim() || a.split(",")[0];
    const name = `${city(t.load.pickupAddress)} → ${city(t.load.dropAddress)}`;
    corridorCounts.set(name, (corridorCounts.get(name) ?? 0) + 1);
  }

  const [verifiedAgencies, verifiedDrivers] = await Promise.all([
    db.organization.count({ where: { type: "AGENCY", verificationStatus: "VERIFIED" } }),
    db.driver.count({ where: { verificationStatus: "VERIFIED" } }),
  ]);

  return {
    currency: reportCcy,
    totalTrips: trips.length,
    completedTrips: completed.length,
    gmvMinor: gmv,
    payLaterVolumeMinor: payLaterVolume,
    payLaterShare: gmv > 0 ? payLaterVolume / gmv : 0,
    creditOutstandingMinor: outstanding,
    onTimeRepaymentRate: settled.length ? onTime / settled.length : null,
    avgDeliveryToPayoutHours: payoutLags.length ? payoutLags.reduce((a, b) => a + b, 0) / payoutLags.length : null,
    activeTrucks,
    verifiedAgencies,
    verifiedDrivers,
    tripsPerWeek: weeks.map(({ week, trips, payLater }) => ({ week, trips, payLater })),
    corridors: [...corridorCounts.entries()].map(([name, trips]) => ({ name, trips })).sort((a, b) => b.trips - a.trips),
  };
}

export async function paymentsOverview() {
  const [payouts, drawdowns, repayments, ledger] = await Promise.all([
    db.payoutInstruction.findMany({ orderBy: { createdAt: "desc" }, take: 150, include: { driver: { select: { name: true } }, trip: { select: { loadId: true, load: { select: { agency: { select: { name: true } } } } } } } }),
    db.drawdown.findMany({ orderBy: { createdAt: "desc" }, take: 150, include: { creditLine: { include: { org: { select: { name: true } } } }, trip: { select: { loadId: true } } } }),
    db.repayment.findMany({ orderBy: { paidAt: "desc" }, take: 100, include: { drawdown: { include: { creditLine: { include: { org: { select: { name: true } } } }, trip: { select: { id: true } } } } } }),
    db.ledgerEntry.findMany({ orderBy: [{ createdAt: "desc" }, { debitMinor: "desc" }], take: 300 }),
  ]);
  return { payouts, drawdowns, repayments, ledger };
}
