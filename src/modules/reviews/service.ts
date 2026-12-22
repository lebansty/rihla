import "server-only";
import type { Review } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { badRequest, forbidden, notFound } from "@/lib/http";
import type { Actor } from "@/lib/auth/actor";
import { recordTripEvent } from "@/modules/trips/service";
import { notify } from "@/modules/notifications/service";
import { canReviewTrip, fromAggregate, NO_RATING, reviewSchema, type RatingSummary } from "./rules";

export type { RatingSummary } from "./rules";

/**
 * The agency reviews the driver, or the driver reviews the agency, once the trip is delivered.
 * One review per side per trip; sending again changes it.
 */
export async function submitReview(actor: Actor, tripId: string, raw: unknown): Promise<Review> {
  if (actor.role !== "AGENCY" && actor.role !== "DRIVER") throw forbidden("Only the agency and the driver can review a trip");
  const input = reviewSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const trip = await tx.trip.findUnique({ where: { id: tripId }, include: { load: { select: { agencyOrgId: true } } } });
    if (!trip) throw notFound("Trip not found");
    if (actor.role === "AGENCY" && trip.load.agencyOrgId !== actor.orgId) throw forbidden();
    if (actor.role === "DRIVER" && (!actor.driverId || trip.driverId !== actor.driverId)) throw forbidden();
    if (!trip.driverId || !canReviewTrip(trip.status, true)) throw badRequest("You can leave a review once the load is delivered.", "NOT_REVIEWABLE");

    const key = { tripId_authorRole: { tripId, authorRole: actor.role } };
    const before = await tx.review.findUnique({ where: key });
    const review = await tx.review.upsert({
      where: key,
      create: { tripId, authorRole: actor.role, authorUserId: actor.userId, driverId: trip.driverId, orgId: trip.load.agencyOrgId, rating: input.rating, comment: input.comment ?? null },
      update: { rating: input.rating, comment: input.comment ?? null, authorUserId: actor.userId },
    });
    const who = actor.role === "AGENCY" ? "Agency rated the driver" : "Driver rated the agency";
    await recordTripEvent(tx, { tripId, type: before ? "REVIEW_UPDATED" : "REVIEWED", note: `${who} ${input.rating}/5`, actorUserId: actor.userId });
    await writeAudit(tx, { actorUserId: actor.userId, action: before ? "REVIEW_UPDATED" : "REVIEW_CREATED", entityType: "Review", entityId: review.id, before: before ?? undefined, after: review });
    if (!before) {
      if (actor.role === "AGENCY") notify({ driverId: trip.driverId }, "New review", `The agency rated your trip ${input.rating}/5`);
      else notify({ orgId: trip.load.agencyOrgId }, "New review", `The driver rated your company ${input.rating}/5`);
    }
    return review;
  });
}

/** Average rating agencies gave each driver. */
export async function driverRatings(driverIds: string[]): Promise<Map<string, RatingSummary>> {
  const ids = [...new Set(driverIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.review.groupBy({ by: ["driverId"], where: { driverId: { in: ids }, authorRole: "AGENCY" }, _avg: { rating: true }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.driverId, fromAggregate(r._avg.rating, r._count._all)]));
}

/** Average rating drivers gave each agency. */
export async function agencyRatings(orgIds: string[]): Promise<Map<string, RatingSummary>> {
  const ids = [...new Set(orgIds)];
  if (ids.length === 0) return new Map();
  const rows = await db.review.groupBy({ by: ["orgId"], where: { orgId: { in: ids }, authorRole: "DRIVER" }, _avg: { rating: true }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.orgId, fromAggregate(r._avg.rating, r._count._all)]));
}

export async function driverRating(driverId: string): Promise<RatingSummary> {
  return (await driverRatings([driverId])).get(driverId) ?? NO_RATING;
}

export async function agencyRating(orgId: string): Promise<RatingSummary> {
  return (await agencyRatings([orgId])).get(orgId) ?? NO_RATING;
}

export interface ReviewView {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  /** Who wrote it: the agency's name (review of a driver) or the driver's name (review of an agency). */
  by: string;
}

/** Latest reviews written about a driver (by agencies) or about an agency (by drivers). */
export async function reviewsAbout(subject: { driverId: string } | { orgId: string }, take = 10): Promise<ReviewView[]> {
  const isDriver = "driverId" in subject;
  const rows = await db.review.findMany({
    where: isDriver ? { driverId: subject.driverId, authorRole: "AGENCY" } : { orgId: subject.orgId, authorRole: "DRIVER" },
    orderBy: { updatedAt: "desc" },
    take,
    include: { org: { select: { name: true } }, driver: { select: { name: true } } },
  });
  return rows.map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, createdAt: r.updatedAt, by: isDriver ? r.org.name : r.driver.name }));
}

/** A trip's two reviews from the actor's point of view: the one they wrote and the one written about them. */
export function tripReviewsFor(actor: Actor, reviews: Review[]): { mine: Review | null; theirs: Review | null } {
  const mineRole = actor.role === "DRIVER" ? "DRIVER" : "AGENCY";
  return { mine: reviews.find((r) => r.authorRole === mineRole) ?? null, theirs: reviews.find((r) => r.authorRole !== mineRole) ?? null };
}
