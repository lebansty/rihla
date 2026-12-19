import "server-only";
import { randomUUID } from "crypto";
import type { DocKind, DocOwnerType, Document } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { MAX_UPLOAD_BYTES, extensionFor, sniffMime, type AllowedMime } from "./fileType";

export interface ValidatedUpload {
  buffer: Buffer;
  mimeType: AllowedMime;
  size: number;
  originalName: string;
}

/** Server-side type and size check for an uploaded file. */
export async function validateUpload(file: unknown, label: string): Promise<ValidatedUpload> {
  if (!(file instanceof File) || file.size === 0) throw badRequest(`${label} is required`, "FILE_REQUIRED");
  if (file.size > MAX_UPLOAD_BYTES) throw badRequest(`${label} must be 5 MB or smaller`, "FILE_TOO_LARGE");
  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffMime(buffer);
  if (!mimeType) throw badRequest(`${label} must be a JPG, PNG or PDF file`, "FILE_TYPE");
  return { buffer, mimeType, size: buffer.length, originalName: file.name.slice(0, 200) };
}

/** Put the bytes in object storage. Call before the DB transaction that records the document. */
export async function storeUpload(
  upload: ValidatedUpload,
  ownerType: DocOwnerType,
  kind: DocKind,
): Promise<{ storageKey: string }> {
  const storageKey = `${ownerType.toLowerCase()}/${kind.toLowerCase()}/${randomUUID()}.${extensionFor(upload.mimeType)}`;
  await storage().put(storageKey, upload.buffer, upload.mimeType);
  return { storageKey };
}

export async function recordDocument(
  tx: Db,
  input: {
    ownerType: DocOwnerType;
    ownerId: string;
    kind: DocKind;
    storageKey: string;
    upload: ValidatedUpload;
    uploadedById: string | null;
    countryCode: string;
  },
): Promise<Document> {
  return tx.document.create({
    data: {
      ownerType: input.ownerType,
      ownerId: input.ownerId,
      kind: input.kind,
      storageKey: input.storageKey,
      mimeType: input.upload.mimeType,
      size: input.upload.size,
      originalName: input.upload.originalName,
      uploadedById: input.uploadedById,
      countryCode: input.countryCode,
    },
  });
}

export async function saveDocument(input: {
  file: unknown;
  label: string;
  ownerType: DocOwnerType;
  ownerId: string;
  kind: DocKind;
  uploadedById: string | null;
  countryCode: string;
}): Promise<Document> {
  const upload = await validateUpload(input.file, input.label);
  const { storageKey } = await storeUpload(upload, input.ownerType, input.kind);
  return recordDocument(db, { ...input, storageKey, upload });
}

export async function listDocuments(ownerType: DocOwnerType, ownerId: string, kinds?: DocKind[]): Promise<Document[]> {
  return db.document.findMany({
    where: { ownerType, ownerId, ...(kinds ? { kind: { in: kinds } } : {}) },
    orderBy: { createdAt: "asc" },
  });
}

export async function countDocuments(tx: Db, ownerType: DocOwnerType, ownerId: string, kind: DocKind): Promise<number> {
  return tx.document.count({ where: { ownerType, ownerId, kind } });
}

export async function markOwnerDocumentsVerified(tx: Db, ownerType: DocOwnerType, ownerId: string): Promise<void> {
  await tx.document.updateMany({ where: { ownerType, ownerId, verifiedAt: null }, data: { verifiedAt: new Date() } });
}

export async function canView(actor: Actor, doc: Document): Promise<boolean> {
  if (actor.role === "ADMIN") return true;
  if (doc.ownerType === "ORGANIZATION") return actor.orgId === doc.ownerId;
  if (doc.ownerType === "DRIVER") return actor.driverId === doc.ownerId;
  if (doc.ownerType === "TRIP") {
    // Trip photos are visible to the trip's agency and driver (resolved through the trips module's service).
    const { getTripParties } = await import("@/modules/trips/service");
    const p = await getTripParties(doc.ownerId);
    if (!p) return false;
    return (actor.orgId !== null && p.agencyOrgId === actor.orgId) || (actor.driverId !== null && p.driverId === actor.driverId);
  }
  return false;
}

/** Authorize and return a short-lived signed URL for a document. */
export async function signedUrlFor(actor: Actor, docId: string): Promise<{ url: string; mimeType: string }> {
  const doc = await db.document.findUnique({ where: { id: docId } });
  if (!doc) throw notFound("Document not found");
  if (!(await canView(actor, doc))) throw forbidden();
  return { url: await storage().signedViewUrl(doc.storageKey, doc.mimeType), mimeType: doc.mimeType };
}
