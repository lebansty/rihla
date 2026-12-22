import "server-only";
import type { Actor } from "@/lib/auth/actor";
import { forbidden } from "@/lib/http";
import { db } from "@/lib/db";
import { activeTripForDriver, getTripByLoadForActor, getTripForActor, listTripsForAgency, listTripsForDriver, tripDocuments } from "@/modules/trips/service";
import { listOpenLoads, paymentOptions } from "@/modules/marketplace/service";
import { listBidsForLoad, myBids } from "@/modules/marketplace/bids";
import { getDriverById, vehicleChangeRequestsForDriver } from "@/modules/fleet/service";
import { listDocuments } from "@/modules/documents/service";
import { drawdownsForOrg, getCreditSummary } from "@/modules/credit/service";
import { getOrganization, listClearingAgents } from "@/modules/identity/service";
import { agencyRating, agencyRatings, driverRating, driverRatings, reviewsAbout, tripReviewsFor } from "@/modules/reviews/service";
import { canReviewTrip, NO_RATING } from "@/modules/reviews/rules";
import { VEHICLE_TYPES, capacityFor, vehicleLabel } from "@/modules/fleet/vehicleTypes";

/**
 * JSON views for the mobile app. Each one reuses the service the matching web page uses and only reshapes it.
 * Rule: the pickup and delivery codes are handed over in person, so they never go to a driver.
 */

type WithCodes = { pickupOtp?: string; deliveryOtp?: string };
function hideCodes<T extends WithCodes>(actor: Actor, trip: T): Omit<T, "pickupOtp" | "deliveryOtp"> | T {
  if (actor.role !== "DRIVER") return trip;
  const { pickupOtp: _p, deliveryOtp: _d, ...rest } = trip;
  return rest;
}

function docView(d: { id: string; kind: string; mimeType: string; createdAt: Date; verifiedAt: Date | null; originalName: string | null }) {
  return { id: d.id, kind: d.kind, mimeType: d.mimeType, createdAt: d.createdAt, verifiedAt: d.verifiedAt, name: d.originalName, url: `/api/documents/${d.id}` };
}

function vehicleView(type: string | null | undefined) {
  return { type: type ?? null, label: type ? vehicleLabel(type) : null, capacityTonnes: type ? capacityFor(type) : null };
}

function requireDriver(actor: Actor): string {
  if (actor.role !== "DRIVER" || !actor.driverId) throw forbidden();
  return actor.driverId;
}
function requireAgency(actor: Actor): string {
  if (actor.role !== "AGENCY" || !actor.orgId) throw forbidden();
  return actor.orgId;
}

export async function meView(actor: Actor) {
  const driver = actor.driverId ? await getDriverById(actor.driverId) : null;
  const org = actor.orgId ? await getOrganization(actor.orgId) : null;
  return {
    user: { id: actor.userId, role: actor.role, name: actor.name, phone: actor.phone, language: actor.language, countryCode: actor.countryCode, timezone: actor.timezone, verificationStatus: actor.verificationStatus },
    driver: driver && { id: driver.id, name: driver.name, companyName: driver.companyName, vehicleNumber: driver.vehicleNumber, vehicle: vehicleView(driver.vehicleType), available: driver.available, rejectionReason: driver.rejectionReason },
    org: org && { id: org.id, name: org.name, countryCode: org.countryCode, verificationStatus: org.verificationStatus, rejectionReason: org.rejectionReason },
  };
}

// ---------------------------------------------------------------- driver

export async function driverHomeView(actor: Actor) {
  const driverId = requireDriver(actor);
  const [driver, trip, bids, trips, rating] = await Promise.all([getDriverById(driverId), activeTripForDriver(driverId), myBids(actor), listTripsForDriver(driverId), driverRating(driverId)]);
  const paidMinor = trips.flatMap((t) => t.payouts).filter((p) => p.status === "PAID").reduce((s, p) => s + p.amountMinor, 0);
  return {
    driver: driver && { available: driver.available, vehicleNumber: driver.vehicleNumber, vehicle: vehicleView(driver.vehicleType), rejectionReason: driver.rejectionReason },
    verificationStatus: actor.verificationStatus,
    activeTrip: trip && hideCodes(actor, trip),
    bids: bids.filter((b) => b.status !== "WITHDRAWN").slice(0, 10),
    earnings: { paidMinor, currency: trips[0]?.load.currency ?? null, completedTrips: trips.filter((t) => t.status === "CLOSED").length },
    rating,
  };
}

export async function driverLoadsView(actor: Actor) {
  const driverId = requireDriver(actor);
  const [driver, loads, trip] = await Promise.all([getDriverById(driverId), listOpenLoads(actor), activeTripForDriver(driverId)]);
  const ratings = await agencyRatings(loads.map((l) => l.agencyOrgId));
  return {
    vehicle: vehicleView(driver?.vehicleType),
    canAccept: actor.verificationStatus === "VERIFIED" && !trip && !!driver?.vehicleType,
    activeTripId: trip?.id ?? null,
    loads: loads.map((l) => ({ ...l, vehicle: vehicleView(l.vehicleType), agencyRating: ratings.get(l.agencyOrgId) ?? NO_RATING, myBid: l.bids[0] ?? null, activeBids: l._count.bids, bids: undefined, _count: undefined })),
  };
}

export async function driverTripsView(actor: Actor) {
  const driverId = requireDriver(actor);
  const trips = await listTripsForDriver(driverId);
  return { trips: trips.map((t) => hideCodes(actor, t)) };
}

export async function driverProfileView(actor: Actor) {
  const driverId = requireDriver(actor);
  const [driver, requests, docs, rating, reviews] = await Promise.all([getDriverById(driverId), vehicleChangeRequestsForDriver(driverId), listDocuments("DRIVER", driverId), driverRating(driverId), reviewsAbout({ driverId })]);
  return {
    rating,
    reviews,
    driver: driver && { id: driver.id, name: driver.name, companyName: driver.companyName, licenceNumber: driver.licenceNumber, vehicleNumber: driver.vehicleNumber, vehicle: vehicleView(driver.vehicleType), available: driver.available, verificationStatus: driver.verificationStatus, rejectionReason: driver.rejectionReason },
    vehicleChangeRequests: requests,
    documents: docs.map(docView),
    vehicleTypes: VEHICLE_TYPES,
  };
}

// ---------------------------------------------------------------- shared

/** The actor's review of this trip, the other side's review of them, and whether they can review now. */
export function tripReviews(actor: Actor, trip: { status: string; driverId: string | null; reviews: Parameters<typeof tripReviewsFor>[1] }) {
  const mine = actor.role === "DRIVER" ? trip.driverId === actor.driverId : actor.role === "AGENCY";
  return { ...tripReviewsFor(actor, trip.reviews), canReview: mine && canReviewTrip(trip.status, !!trip.driverId) };
}

export async function tripView(actor: Actor, tripId: string) {
  const trip = await getTripForActor(actor, tripId);
  const docs = await tripDocuments(trip.id);
  const [agencyStars, driverStars] = await Promise.all([agencyRating(trip.load.agencyOrgId), trip.driverId ? driverRating(trip.driverId) : NO_RATING]);
  return { trip: hideCodes(actor, trip), documents: docs.map(docView), reviews: tripReviews(actor, trip), agencyRating: agencyStars, driverRating: driverStars };
}

/** Activity feed: the latest trip events on the actor's trips (notifications are not stored separately). */
export async function activityView(actor: Actor) {
  const where = actor.role === "DRIVER" ? { trip: { driverId: requireDriver(actor) } } : { trip: { load: { agencyOrgId: requireAgency(actor) } } };
  const events = await db.tripEvent.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 40,
    include: { trip: { select: { id: true, loadId: true, status: true, load: { select: { pickupAddress: true, dropAddress: true } } } } },
  });
  return { items: events.map((e) => ({ id: e.id, type: e.type, from: e.fromStatus, to: e.toStatus, note: e.note, createdAt: e.createdAt, tripId: e.trip.id, loadId: e.trip.loadId, tripStatus: e.trip.status, pickupAddress: e.trip.load.pickupAddress, dropAddress: e.trip.load.dropAddress })) };
}

// ---------------------------------------------------------------- agency

export async function agencyHomeView(actor: Actor) {
  const orgId = requireAgency(actor);
  const [credit, drawdowns, trips] = await Promise.all([getCreditSummary(orgId), drawdownsForOrg(orgId), listTripsForAgency(orgId)]);
  return { verificationStatus: actor.verificationStatus, orgName: actor.orgName, credit, drawdowns: drawdowns.slice(0, 5), trips: trips.slice(0, 20) };
}

export async function agencyLoadsView(actor: Actor) {
  const orgId = requireAgency(actor);
  return { trips: await listTripsForAgency(orgId) };
}

export async function agencyLoadView(actor: Actor, loadId: string) {
  requireAgency(actor);
  const trip = await getTripByLoadForActor(actor, loadId);
  const [docs, bids] = await Promise.all([tripDocuments(trip.id), listBidsForLoad(actor, loadId)]);
  const ratings = await driverRatings([...bids.map((b) => b.driverId), ...(trip.driverId ? [trip.driverId] : [])]);
  return {
    trip,
    documents: docs.map(docView),
    bids: bids.map((b) => ({ ...b, driver: { ...b.driver, vehicle: vehicleView(b.driver.vehicleType), rating: ratings.get(b.driverId) ?? NO_RATING, _count: undefined } })),
    driverRating: trip.driverId ? (ratings.get(trip.driverId) ?? NO_RATING) : null,
    reviews: tripReviews(actor, trip),
  };
}

export async function postOptionsView(actor: Actor) {
  const orgId = requireAgency(actor);
  const [credit, pay] = await Promise.all([getCreditSummary(orgId), paymentOptions(actor)]);
  return { credit, payment: pay, vehicleTypes: VEHICLE_TYPES, countryCode: actor.countryCode };
}

export async function payLaterView(actor: Actor) {
  const orgId = requireAgency(actor);
  const [credit, drawdowns] = await Promise.all([getCreditSummary(orgId), drawdownsForOrg(orgId)]);
  return { credit, drawdowns };
}

export async function agencyProfileView(actor: Actor) {
  const orgId = requireAgency(actor);
  const [org, docs, clearingAgents, rating, reviews] = await Promise.all([getOrganization(orgId), listDocuments("ORGANIZATION", orgId), listClearingAgents(orgId), agencyRating(orgId), reviewsAbout({ orgId })]);
  return { org, documents: docs.map(docView), clearingAgents, rating, reviews };
}
