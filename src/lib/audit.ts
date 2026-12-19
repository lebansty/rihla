import "server-only";
import type { Prisma } from "@prisma/client";
import type { Db } from "@/lib/db";

export interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

function json(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

/** Append an audit row: who did what, when, with before/after snapshots. */
export async function writeAudit(tx: Db, a: AuditInput): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorUserId: a.actorUserId ?? null,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      before: json(a.before),
      after: json(a.after),
    },
  });
}
