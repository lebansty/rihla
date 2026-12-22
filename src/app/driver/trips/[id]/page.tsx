import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { AppError } from "@/lib/http";
import { getTripForActor, tripDocuments } from "@/modules/trips/service";
import { TripStatusChip } from "@/components/status";
import { AutoRefresh } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatCargo, shortPlace } from "@/lib/format";
import { agencyRating, tripReviewsFor } from "@/modules/reviews/service";
import { canReviewTrip } from "@/modules/reviews/rules";
import { RatingBadge, TripReviewCard } from "@/components/reviews";
import { ClearingAgentContacts } from "@/components/clearing-agents";
import { Card } from "@/components/ui/primitives";
import { isLatLngArray, type LatLng } from "@/lib/geo/geo";
import { TripFlow } from "./trip-flow";

export const dynamic = "force-dynamic";

export default async function DriverTrip({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor(["DRIVER"]);
  const { id } = await params;
  let trip;
  try {
    trip = await getTripForActor(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  if (trip.driverId !== actor.driverId) notFound();
  const docs = await tripDocuments(trip.id);
  const { load } = trip;
  const [stars, reviews] = [await agencyRating(load.agencyOrgId), tripReviewsFor(actor, trip.reviews)];
  const cargo = formatCargo(load);
  const agents = load.agency.clearingAgents.map((a) => ({ id: a.id, name: a.name, phone: a.phone }));
  return (
    <div className="space-y-4">
      <AutoRefresh ms={5000} />
      <Link href="/driver" className="inline-flex items-center gap-1 text-sm text-slate-500">
        <ArrowLeft className="size-4 rtl-flip" /> Home
      </Link>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold leading-tight">
            {shortPlace(load.pickupAddress)} → {shortPlace(load.dropAddress)}
          </h1>
          <p className="text-sm text-slate-500">
            {load.goodsType} · {load.weightTonnes} t · {formatMoney(trip.priceMinor, load.currency)} · {load.agency.name}
          </p>
          <RatingBadge rating={stars} />
          {cargo && <p className="text-sm text-slate-600" data-testid="trip-cargo">Cargo: {cargo}</p>}
        </div>
        <TripStatusChip status={trip.status} className="shrink-0 px-3 py-1 text-sm" />
      </div>
      <TripFlow
        timezone={actor.timezone}
        trip={{
          id: trip.id,
          status: trip.status,
          pickupVerified: !!trip.pickupVerifiedAt,
          payLater: load.paymentMethod === "PAY_LATER",
          financeStatus: trip.drawdown?.status ?? null,
          pickupAddress: load.pickupAddress,
          dropAddress: load.dropAddress,
          pickup: [load.pickupLat, load.pickupLng],
          drop: [load.dropLat, load.dropLng],
          route: (isLatLngArray(load.routeGeometry) ? load.routeGeometry : []) as LatLng[],
          pickupPhotos: docs.filter((d) => d.kind === "PICKUP_PHOTO").map((d) => d.id),
          podPhotos: docs.filter((d) => d.kind === "POD").map((d) => d.id),
          deliveryOtpRequired: load.deliveryOtpRequired,
          payouts: trip.payouts.map((p) => ({ stage: p.stage, status: p.status, amountMinor: p.amountMinor, currency: p.currency, ref: p.lenderTxnRef, paidAt: p.paidAt?.toISOString() ?? null })),
          agencyPhone: null,
        }}
      />
      {canReviewTrip(trip.status, true) || reviews.mine || reviews.theirs ? (
        <TripReviewCard tripId={trip.id} subject="the agency" mine={reviews.mine} theirs={reviews.theirs} canReview={canReviewTrip(trip.status, true)} />
      ) : null}
      {agents.length > 0 && !["CANCELLED", "CLOSED"].includes(trip.status) && (
        <Card className="space-y-2 p-4">
          <p className="font-semibold">Clearing agents</p>
          <p className="text-xs text-slate-500">The agency&apos;s customs clearing agents. Call them for border or port paperwork.</p>
          <ClearingAgentContacts agents={agents} />
        </Card>
      )}
    </div>
  );
}
