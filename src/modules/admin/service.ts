import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { listDocuments, markOwnerDocumentsVerified } from "@/modules/documents/service";
import { defaultCreditFor } from "@/modules/credit/defaults";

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
      if (status === "VERIFIED") {
        await markOwnerDocumentsVerified(tx, "ORGANIZATION", input.id);
        // Every approved agency gets Pay Later credit. Never overwrites a limit the admin already set
        // (ON CONFLICT DO NOTHING on orgId: safe inside the transaction).
        const credit = defaultCreditFor(after.countryCode);
        const made = await tx.creditLine.createMany({
          data: [{ orgId: input.id, limitMinor: credit.limitMinor, currency: credit.currency, allowedTenors: credit.allowedTenors, countryCode: after.countryCode }],
          skipDuplicates: true,
        });
        // A line with no credit at all (e.g. created at 0 before approval) also gets the default.
        const raised = await tx.creditLine.updateMany({
          where: { orgId: input.id, limitMinor: 0 },
          data: { limitMinor: credit.limitMinor, currency: credit.currency, allowedTenors: credit.allowedTenors },
        });
        if (made.count + raised.count > 0) await writeAudit(tx, { actorUserId: actor.userId, action: "CREDIT_LINE_DEFAULT", entityType: "Organization", entityId: input.id, after: credit });
      }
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

export async function auditFor(entityType: string, entityId: string) {
  return db.auditLog.findMany({ where: { entityType, entityId }, orderBy: { createdAt: "asc" } });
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
