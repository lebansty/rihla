import "server-only";
import { z } from "zod";
import type { Driver, VehicleType } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { badRequest, conflict, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { recordDocument, storeUpload, validateUpload } from "@/modules/documents/service";
import { notify } from "@/modules/notifications/service";
import { capacityFor, normalizeVehicleNumber, vehicleLabel, VEHICLE_NUMBER_RE, VEHICLE_TYPE_VALUES } from "./vehicleTypes";

export async function getDriverById(driverId: string): Promise<Driver | null> {
  return db.driver.findUnique({ where: { id: driverId } });
}

export async function getDriverWithUser(driverId: string) {
  return db.driver.findUnique({ where: { id: driverId }, include: { user: { select: { phone: true } } } });
}

/** Drivers can only change their availability themselves. Vehicle type and number change through a request to Rihla. */
export const driverProfileSchema = z.object({ available: z.boolean() });

export async function updateDriverProfile(actor: Actor, raw: unknown): Promise<Driver> {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  const input = driverProfileSchema.parse(raw);
  const before = await db.driver.findUniqueOrThrow({ where: { id: actor.driverId } });
  const after = await db.driver.update({ where: { id: actor.driverId }, data: { available: input.available } });
  await writeAudit(db, { actorUserId: actor.userId, action: "DRIVER_PROFILE_UPDATED", entityType: "Driver", entityId: after.id, before: { available: before.available }, after: { available: after.available } });
  return after;
}

export const vehicleChangeSchema = z.object({
  vehicleType: z.enum(VEHICLE_TYPE_VALUES, { message: "Choose your vehicle type" }),
  vehicleNumber: z
    .string()
    .transform(normalizeVehicleNumber)
    .pipe(z.string().regex(VEHICLE_NUMBER_RE, "Letters and numbers only, 4–15 characters")),
});

/** Driver asks Rihla to change their vehicle. Needs the new registration (RC) document. One pending request at a time. */
export async function requestVehicleChange(actor: Actor, form: FormData) {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  const input = vehicleChangeSchema.parse({ vehicleType: form.get("vehicleType"), vehicleNumber: form.get("vehicleNumber") });
  const driver = await db.driver.findUniqueOrThrow({ where: { id: actor.driverId } });
  if (driver.vehicleType === input.vehicleType && driver.vehicleNumber === input.vehicleNumber) throw badRequest("That is already your registered vehicle.");
  if (await db.vehicleChangeRequest.findFirst({ where: { driverId: driver.id, status: "PENDING" } })) throw conflict("You already have a change request waiting for Rihla. You'll be notified when it is reviewed.");
  const upload = await validateUpload(form.get("rcDoc"), "Vehicle registration (RC) document");
  const { storageKey } = await storeUpload(upload, "DRIVER", "RC");
  return db.$transaction(async (tx) => {
    const doc = await recordDocument(tx, { ownerType: "DRIVER", ownerId: driver.id, kind: "RC", storageKey, upload, uploadedById: actor.userId, countryCode: driver.countryCode });
    // ON CONFLICT DO NOTHING on the "one pending request per driver" partial unique index.
    const { count } = await tx.vehicleChangeRequest.createMany({
      data: [{ driverId: driver.id, vehicleType: input.vehicleType as VehicleType, vehicleNumber: input.vehicleNumber, documentId: doc.id }],
      skipDuplicates: true,
    });
    if (count === 0) throw conflict("You already have a change request waiting for Rihla.");
    const req = await tx.vehicleChangeRequest.findFirstOrThrow({ where: { driverId: driver.id, status: "PENDING" } });
    await writeAudit(tx, { actorUserId: actor.userId, action: "VEHICLE_CHANGE_REQUESTED", entityType: "VehicleChangeRequest", entityId: req.id, before: { vehicleType: driver.vehicleType, vehicleNumber: driver.vehicleNumber }, after: req });
    return req;
  });
}

export async function vehicleChangeRequestsForDriver(driverId: string) {
  return db.vehicleChangeRequest.findMany({ where: { driverId }, orderBy: { createdAt: "desc" }, take: 5 });
}

export async function pendingVehicleChangeRequests() {
  const rows = await db.vehicleChangeRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { driver: { include: { user: { select: { phone: true } } } } },
  });
  const docs = await db.document.findMany({ where: { id: { in: rows.map((r) => r.documentId) } }, select: { id: true, mimeType: true } });
  return rows.map((r) => ({ ...r, document: docs.find((d) => d.id === r.documentId) ?? null }));
}

/** Admin approves (applies the new vehicle) or rejects a change request. Active trips keep their vehicle. */
export async function decideVehicleChange(actor: Actor, requestId: string, decision: "APPROVE" | "REJECT", reason?: string) {
  if (actor.role !== "ADMIN") throw forbidden();
  if (decision === "REJECT" && !reason?.trim()) throw badRequest("Give a reason so the driver knows what to fix.");
  return db.$transaction(async (tx) => {
    const req = await tx.vehicleChangeRequest.findUnique({ where: { id: requestId }, include: { driver: true } });
    if (!req) throw notFound("Request not found");
    if (req.status !== "PENDING") throw conflict("This request was already decided.");
    const now = new Date();
    const done = await tx.vehicleChangeRequest.updateMany({
      where: { id: req.id, status: "PENDING" },
      data: { status: decision === "APPROVE" ? "APPROVED" : "REJECTED", reason: decision === "REJECT" ? reason!.trim() : null, decidedAt: now, decidedById: actor.userId },
    });
    if (done.count === 0) throw conflict("This request was already decided.");
    if (decision === "APPROVE") {
      const before = { vehicleType: req.driver.vehicleType, vehicleNumber: req.driver.vehicleNumber, capacityTonnes: req.driver.capacityTonnes };
      const after = { vehicleType: req.vehicleType, vehicleNumber: req.vehicleNumber, capacityTonnes: capacityFor(req.vehicleType) };
      await tx.driver.update({ where: { id: req.driverId }, data: after });
      await tx.document.updateMany({ where: { id: req.documentId }, data: { verifiedAt: now } });
      await writeAudit(tx, { actorUserId: actor.userId, action: "VEHICLE_CHANGE_APPROVED", entityType: "Driver", entityId: req.driverId, before, after });
      notify({ driverId: req.driverId }, "Vehicle change approved", `${vehicleLabel(req.vehicleType)} · ${req.vehicleNumber}`);
    } else {
      await writeAudit(tx, { actorUserId: actor.userId, action: "VEHICLE_CHANGE_REJECTED", entityType: "VehicleChangeRequest", entityId: req.id, after: { reason } });
      notify({ driverId: req.driverId }, "Vehicle change not approved", reason!.trim());
    }
    return tx.vehicleChangeRequest.findUniqueOrThrow({ where: { id: req.id } });
  });
}

/** Drivers grouped by the optional company name; owner-drivers (no company) listed separately. */
export async function driversByCompany() {
  const drivers = await db.driver.findMany({ orderBy: [{ companyName: "asc" }, { name: "asc" }], include: { user: { select: { phone: true } } } });
  const companies = new Map<string, typeof drivers>();
  const ownerDrivers: typeof drivers = [];
  for (const d of drivers) {
    const key = d.companyName?.trim();
    if (!key) ownerDrivers.push(d);
    else companies.set(key, [...(companies.get(key) ?? []), d]);
  }
  return { companies: [...companies.entries()].map(([name, list]) => ({ name, drivers: list })), ownerDrivers };
}
