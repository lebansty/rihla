import "server-only";
import { z } from "zod";
import type { LocationPing, TripStatus } from "@prisma/client";
import { db, type Db } from "@/lib/db";
import { config } from "@/lib/config";
import { AppError, badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { bearing, isLatLngArray, remainingAlongRoute, resample, type LatLng } from "@/lib/geo/geo";
import { recordTripEvent, transitionTrip } from "@/modules/trips/service";
import { ACTIVE_TRIP_STATUSES, MOVING_STATUSES } from "@/modules/trips/stateMachine";

export const pingBatchSchema = z.object({
  pings: z
    .array(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        accuracy: z.number().nonnegative().nullish(),
        speed: z.number().nullish(),
        heading: z.number().nullish(),
        recordedAt: z.coerce.date(),
      }),
    )
    .min(1)
    .max(500),
});

async function loadTrip(tripId: string) {
  const t = await db.trip.findUnique({
    where: { id: tripId },
    select: {
      id: true,
      status: true,
      driverId: true,
      pickupVerifiedAt: true,
      updatedAt: true,
      load: { select: { agencyOrgId: true, routeGeometry: true, distanceMeters: true, durationSeconds: true, pickupLat: true, pickupLng: true, dropLat: true, dropLng: true } },
    },
  });
  if (!t) throw notFound("Trip not found");
  return t;
}

function assertCanTrack(actor: Actor, t: { driverId: string | null; load: { agencyOrgId: string } }) {
  if (actor.role === "ADMIN" || actor.role === "LENDER") return;
  if (actor.role === "AGENCY" && t.load.agencyOrgId === actor.orgId) return;
  if (actor.role === "DRIVER" && t.driverId === actor.driverId) return;
  throw forbidden();
}

async function simulationRunning(tx: Db, tripId: string): Promise<boolean> {
  return (await tx.locationPing.count({ where: { tripId, simulated: true, recordedAt: { gt: new Date() } } })) > 0;
}

/** Driver's phone uploads a batch of GPS pings (sent every ~15 s or after 100 m; retried when offline). */
export async function addPings(actor: Actor, tripId: string, raw: unknown): Promise<{ accepted: number; simulating: boolean }> {
  const { pings } = pingBatchSchema.parse(raw);
  const t = await loadTrip(tripId);
  if (actor.role !== "DRIVER" || t.driverId !== actor.driverId) throw forbidden();
  if (!MOVING_STATUSES.includes(t.status)) throw new AppError(409, "Location sharing is only active during a trip.", "NOT_ACTIVE");
  if (await simulationRunning(db, tripId)) return { accepted: 0, simulating: true };
  const maxTs = Date.now() + 60_000;
  const rows = pings
    .filter((p) => p.recordedAt.getTime() <= maxTs && p.recordedAt.getTime() > Date.now() - 24 * 3600_000)
    .map((p) => ({ tripId, lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, speed: p.speed ?? null, heading: p.heading ?? null, recordedAt: p.recordedAt }));
  if (rows.length) await db.locationPing.createMany({ data: rows });
  return { accepted: rows.length, simulating: false };
}

export interface TrackSnapshot {
  status: TripStatus;
  pings: Pick<LocationPing, "lat" | "lng" | "recordedAt" | "speed" | "heading">[];
  last: { lat: number; lng: number; recordedAt: string; heading: number | null } | null;
  remainingMeters: number;
  etaSeconds: number | null;
  simulating: boolean;
  tripUpdatedAt: string;
}

export async function getTrackSnapshot(actor: Actor, tripId: string, since?: Date): Promise<TrackSnapshot> {
  const t = await loadTrip(tripId);
  assertCanTrack(actor, t);
  const now = new Date();
  const pings = await db.locationPing.findMany({
    where: { tripId, recordedAt: { lte: now, ...(since ? { gt: since } : {}) } },
    orderBy: { recordedAt: "asc" },
    select: { lat: true, lng: true, recordedAt: true, speed: true, heading: true },
    take: 3000,
  });
  const lastPing = pings.length
    ? pings[pings.length - 1]
    : await db.locationPing.findFirst({ where: { tripId, recordedAt: { lte: now } }, orderBy: { recordedAt: "desc" }, select: { lat: true, lng: true, recordedAt: true, speed: true, heading: true } });
  const route: LatLng[] = isLatLngArray(t.load.routeGeometry) ? t.load.routeGeometry : [];
  const total = t.load.distanceMeters;
  const remaining = lastPing && route.length > 1 ? Math.min(total, remainingAlongRoute(route, [lastPing.lat, lastPing.lng])) : total;
  const avgSpeed = t.load.durationSeconds > 0 ? total / t.load.durationSeconds : 12.5;
  const enRoute = ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT"].includes(t.status);
  return {
    status: t.status,
    pings,
    last: lastPing ? { lat: lastPing.lat, lng: lastPing.lng, recordedAt: lastPing.recordedAt.toISOString(), heading: lastPing.heading } : null,
    remainingMeters: t.status === "AT_DROP" || !enRoute ? 0 : Math.round(remaining),
    etaSeconds: enRoute ? Math.round(remaining / avgSpeed) : null,
    simulating: await simulationRunning(db, tripId),
    tripUpdatedAt: t.updatedAt.toISOString(),
  };
}

/**
 * Demo only: replay the planned OSRM route as GPS pings at accelerated speed (a 2-hour drive in ~60 s).
 * Pings are written up-front with future timestamps; readers only ever see pings whose time has come,
 * so the replay keeps running even if the phone screen locks.
 */
export async function simulateTrip(actor: Actor, tripId: string): Promise<{ seconds: number; points: number }> {
  if (!config().DEMO_MODE) throw forbidden("Trip simulation is only available in demo mode");
  const t = await loadTrip(tripId);
  if (actor.role === "DRIVER" ? t.driverId !== actor.driverId : actor.role !== "ADMIN") throw forbidden();
  const route: LatLng[] = isLatLngArray(t.load.routeGeometry) && t.load.routeGeometry.length > 1 ? t.load.routeGeometry : [[t.load.pickupLat, t.load.pickupLng], [t.load.dropLat, t.load.dropLng]];

  const seconds = config().SIMULATION_SECONDS;
  const points = Math.max(30, seconds * 2);
  const path = resample(route, points);
  const realSpeed = t.load.durationSeconds > 0 ? t.load.distanceMeters / t.load.durationSeconds : 12.5;
  const start = Date.now() + 500;
  const step = (seconds * 1000) / (points - 1);

  await db.$transaction(async (tx) => {
    const trip = await tx.trip.findUniqueOrThrow({ where: { id: tripId } });
    if (trip.status === "AT_PICKUP") {
      if (!trip.pickupVerifiedAt) throw badRequest("Verify the pickup code first, then simulate the trip.");
      await transitionTrip(tx, trip, "IN_TRANSIT", actor.userId, { note: "Trip started (demo simulation)" });
    } else if (trip.status !== "IN_TRANSIT") {
      throw badRequest("Simulation runs while the truck is loaded and in transit.");
    }
    await tx.locationPing.deleteMany({ where: { tripId, simulated: true, recordedAt: { gt: new Date() } } });
    await tx.locationPing.createMany({
      data: path.map((p, i) => ({
        tripId,
        lat: p[0],
        lng: p[1],
        accuracy: 8,
        speed: realSpeed,
        heading: i < path.length - 1 ? bearing(p, path[i + 1]) : null,
        recordedAt: new Date(start + i * step),
        simulated: true,
      })),
    });
    await recordTripEvent(tx, { tripId, type: "SIMULATION_STARTED", note: `Demo: replaying the route as GPS in ${seconds} s`, actorUserId: actor.userId });
  });
  return { seconds, points };
}

/** Stop a running replay (e.g. the driver taps 'Arrived at drop' early). */
export async function endSimulation(tx: Db, tripId: string): Promise<void> {
  await tx.locationPing.deleteMany({ where: { tripId, simulated: true, recordedAt: { gt: new Date() } } });
}

/** Admin live map: every active truck with its latest position. */
export async function activeFleet() {
  const trips = await db.trip.findMany({
    where: { status: { in: ACTIVE_TRIP_STATUSES } },
    include: { load: { include: { agency: { select: { name: true } } } }, driver: true },
  });
  const now = new Date();
  return Promise.all(
    trips.map(async (t) => {
      const last = await db.locationPing.findFirst({ where: { tripId: t.id, recordedAt: { lte: now } }, orderBy: { recordedAt: "desc" } });
      return {
        tripId: t.id,
        loadId: t.loadId,
        status: t.status,
        driver: t.driver?.name ?? "—",
        rc: t.driver?.vehicleNumber ?? "",
        agency: t.load.agency.name,
        from: t.load.pickupAddress.split(",")[0],
        to: t.load.dropAddress.split(",")[0],
        lat: last?.lat ?? t.load.pickupLat,
        lng: last?.lng ?? t.load.pickupLng,
        lastSeen: last?.recordedAt.toISOString() ?? null,
      };
    }),
  );
}
