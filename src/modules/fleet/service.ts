import "server-only";
import { z } from "zod";
import type { Driver } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { forbidden } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { TRUCK_TYPE_VALUES } from "./truckTypes";

export async function getDriverById(driverId: string): Promise<Driver | null> {
  return db.driver.findUnique({ where: { id: driverId } });
}

export async function getDriverWithUser(driverId: string) {
  return db.driver.findUnique({ where: { id: driverId }, include: { user: { select: { phone: true } } } });
}

export const driverProfileSchema = z.object({
  truckType: z.enum(TRUCK_TYPE_VALUES).optional(),
  capacityTonnes: z.number().positive().max(60).optional(),
  available: z.boolean().optional(),
});

export async function updateDriverProfile(actor: Actor, raw: unknown): Promise<Driver> {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  const input = driverProfileSchema.parse(raw);
  const before = await db.driver.findUniqueOrThrow({ where: { id: actor.driverId } });
  const after = await db.driver.update({ where: { id: actor.driverId }, data: input });
  await writeAudit(db, { actorUserId: actor.userId, action: "DRIVER_PROFILE_UPDATED", entityType: "Driver", entityId: after.id, before, after });
  return after;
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
