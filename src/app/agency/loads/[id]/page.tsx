import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone, Truck } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { AppError } from "@/lib/http";
import { getTripByLoadForActor, tripDocuments } from "@/modules/trips/service";
import { listBidsForLoad } from "@/modules/marketplace/bids";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { PageHeader } from "@/components/shell";
import { Alert, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { COLLECTION_SOURCE_LABEL, CollectionStatusChip, LoanStatusChip, PayoutStatusChip, SimulatedBadge, TripStatusChip } from "@/components/status";
import { BidList, TabbyRetry } from "./bids";
import { DocThumb, EventTimeline, OtpDisplay, StatusStepper } from "@/components/trip-parts";
import { ActionButton, ReasonAction } from "@/components/actions";
import { AutoRefresh } from "@/components/states";
import { LiveTracking } from "@/components/tracking";
import { RouteMap } from "@/components/map";
import { formatMoney } from "@/lib/money";
import { formatCargo, formatDate, formatDateTime, shortPlace } from "@/lib/format";
import { formatDuration, formatKm, isLatLngArray, type LatLng } from "@/lib/geo/geo";
import { getT } from "@/lib/i18n/server";
import { driverRatings, tripReviewsFor } from "@/modules/reviews/service";
import { canReviewTrip, NO_RATING } from "@/modules/reviews/rules";
import { RatingBadge, TripReviewCard } from "@/components/reviews";

export const dynamic = "force-dynamic";

export default async function LoadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tabby?: string }> }) {
  const actor = await requirePageActor(["AGENCY"]);
  const t = await getT();
  const { id } = await params;
  let trip;
  try {
    trip = await getTripByLoadForActor(actor, id);
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 403)) notFound();
    throw e;
  }
  const docs = await tripDocuments(trip.id);
  const { load, driver, drawdown, payouts, collections } = trip;
  const tabbyResult = (await searchParams).tabby;
  const bids = await listBidsForLoad(actor, load.id);
  const ratings = await driverRatings([...bids.map((b) => b.driverId), ...(driver ? [driver.id] : [])]);
  const reviews = tripReviewsFor(actor, trip.reviews);
  const cargo = formatCargo(load);
  const bidRows = bids.map((b) => ({
    id: b.id,
    amountMinor: b.amountMinor,
    currency: b.currency,
    note: b.note,
    status: b.status,
    driverName: b.driver.name,
    company: b.driver.companyName,
    vehicle: `${b.driver.vehicleNumber} · ${vehicleLabel(b.driver.vehicleType)}`,
    completedTrips: b.completedTrips,
    rating: ratings.get(b.driverId) ?? NO_RATING,
  }));
  const shownCollections = collections.filter((c) => !(c.source === "TABBY" && (c.status === "CANCELLED" || c.status === "FAILED") && collections.some((x) => x.source === "TABBY" && x.createdAt > c.createdAt)));
  const route: LatLng[] = isLatLngArray(load.routeGeometry) ? load.routeGeometry : [];
  const pickup: LatLng = [load.pickupLat, load.pickupLng];
  const drop: LatLng = [load.dropLat, load.dropLng];
  const tracking = ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP", "DELIVERED", "POD_VERIFIED", "CLOSED", "DISPUTED"].includes(trip.status) && trip.status !== "ACCEPTED";
  const awaitingTabby = trip.status === "AWAITING_PAYMENT";
  const showPickupOtp = ["POSTED", "ACCEPTED", "AT_PICKUP"].includes(trip.status) && !trip.pickupVerifiedAt;
  const showDeliveryOtp = load.deliveryOtpRequired && !!trip.pickupVerifiedAt && ["AT_PICKUP", "IN_TRANSIT", "AT_DROP"].includes(trip.status);
  const cancellable = ["AWAITING_PAYMENT", "POSTED", "ACCEPTED", "AT_PICKUP"].includes(trip.status) && !trip.pickupVerifiedAt;
  const confirmBy = trip.deliveredAt ? new Date(trip.deliveredAt.getTime() + 24 * 3600_000) : null;

  return (
    <div className="space-y-6">
      <AutoRefresh ms={4000} />
      <Link href="/agency/loads" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-900">
        <ArrowLeft className="size-4 rtl-flip" /> All loads
      </Link>
      <PageHeader
        title={`${shortPlace(load.pickupAddress)} → ${shortPlace(load.dropAddress)}`}
        subtitle={
          <span>
            {load.goodsType} · {load.weightTonnes} t{cargo ? ` · ${cargo}` : ""} · {vehicleLabel(load.vehicleType)} · {formatKm(load.distanceMeters)} · ~{formatDuration(load.durationSeconds)} · pickup {formatDateTime(load.pickupWindowStart, actor.timezone)}
          </span>
        }
        actions={<TripStatusChip status={trip.status} className="px-3 py-1 text-sm" />}
      />
      <Card className="p-4">
        <StatusStepper status={trip.status} />
      </Card>

      {tabbyResult === "authorized" && <Alert tone="success">Tabby approved the payment. Your load is live for drivers.</Alert>}
      {tabbyResult && tabbyResult !== "authorized" && awaitingTabby && (
        <Alert tone="warn">{tabbyResult === "cancel" ? "You left the Tabby checkout before paying." : tabbyResult === "pending" ? "We are still waiting for Tabby to confirm the payment. This page updates by itself." : "Tabby did not approve this payment."} Drivers can&apos;t see the load until it is paid.</Alert>
      )}
      {awaitingTabby && (
        <Card className="border-amber-300 p-4" data-testid="awaiting-tabby">
          <p className="font-semibold">Waiting for your Tabby payment</p>
          <p className="mb-3 text-sm text-slate-600">Finish the Tabby checkout to make this load visible to drivers, or cancel it below.</p>
          <TabbyRetry loadId={load.id} />
        </Card>
      )}
      {trip.status === "DISPUTED" && <Alert tone="error">Dispute raised: {trip.disputeReason}. Rihla operations will review the proof of delivery and contact you.</Alert>}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {tracking ? (
            <LiveTracking tripId={trip.id} status={trip.status} route={route} pickup={pickup} drop={drop} timezone={actor.timezone} />
          ) : (
            <div className="overflow-hidden rounded-xl border border-navy-100">
              <RouteMap route={route} pickup={pickup} drop={drop} height={380} />
            </div>
          )}

          {(trip.status === "DELIVERED" || docs.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle>Photos & proof of delivery</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {docs.length === 0 ? (
                  <p className="text-sm text-slate-500">No photos yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {docs.map((d) => (
                      <DocThumb key={d.id} id={d.id} mimeType={d.mimeType} label={d.kind === "POD" ? "Proof of delivery" : "Pickup photo"} />
                    ))}
                  </div>
                )}
                {trip.status === "DELIVERED" && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 p-4">
                    <p className="font-semibold">Delivered {formatDateTime(trip.deliveredAt, actor.timezone)}</p>
                    <p className="mb-3 text-sm text-slate-600">
                      Check the proof of delivery. Confirm to release the driver&apos;s payment, or raise a dispute. Auto-confirms at {formatDateTime(confirmBy, actor.timezone)} if no dispute is raised.
                    </p>
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionButton endpoint={`/api/trips/${trip.id}/action`} body={{ action: "CONFIRM_DELIVERY" }} variant="success" size="lg" success="Delivery confirmed · Rihla will pay the driver" data-testid="confirm-delivery">
                        {t("agency.confirmDelivery")}
                      </ActionButton>
                      <ReasonAction endpoint={`/api/trips/${trip.id}/action`} body={{ action: "DISPUTE" }} success="Issue raised · Rihla will review it" field="reason" label={t("agency.raiseDispute")} placeholder="What went wrong? e.g. 3 cartons damaged" submitLabel="Submit dispute" />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {(trip.status === "POSTED" || bidRows.length > 0) && (
            <Card data-testid="bids-card">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>Bids ({bidRows.filter((b) => b.status === "ACTIVE" || b.status === "AWARD_PENDING_PAYMENT").length} open)</CardTitle>
                <span className="text-xs text-slate-500">Your price: {formatMoney(load.priceMinor, load.currency)}</span>
              </CardHeader>
              <CardContent>
                <BidList loadId={load.id} bids={bidRows} postedMinor={load.priceMinor} method={load.paymentMethod} open={trip.status === "POSTED"} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <EventTimeline events={trip.events} timezone={actor.timezone} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {showPickupOtp && <OtpDisplay label={t("agency.pickupOtp")} code={trip.pickupOtp} help={t("agency.pickupOtpHelp")} testId="pickup-otp" />}
          {showDeliveryOtp && <OtpDisplay label={t("agency.deliveryOtp")} code={trip.deliveryOtp} help={t("agency.deliveryOtpHelp")} testId="delivery-otp" />}
          {!load.deliveryOtpRequired && !["CANCELLED", "CLOSED"].includes(trip.status) && (
            <Alert tone="info">
              <span className="font-semibold">Delivery without a code.</span> The driver completes delivery with a photo of the signed delivery note. Check it before you confirm.
            </Alert>
          )}
          {driver && (
            <TripReviewCard tripId={trip.id} subject="the driver" mine={reviews.mine} theirs={reviews.theirs} canReview={canReviewTrip(trip.status, true)} />
          )}

          <Card>
            <CardHeader>
              <CardTitle>Driver</CardTitle>
            </CardHeader>
            <CardContent>
              {driver ? (
                <div className="space-y-2 text-sm" data-testid="assigned-driver">
                  <p className="text-base font-semibold">{driver.name}</p>
                  <RatingBadge rating={ratings.get(driver.id) ?? NO_RATING} />
                  <p className="flex items-center gap-2">
                    <Phone className="size-4 text-slate-400" />
                    <a className="text-brand-700 underline" href={`tel:${driver.user.phone}`}>
                      {driver.user.phone}
                    </a>
                  </p>
                  <p className="flex items-center gap-2">
                    <Truck className="size-4 text-slate-400" /> {driver.vehicleNumber} · {vehicleLabel(driver.vehicleType)}
                  </p>
                  <p className="text-xs text-slate-500">{driver.companyName ? `Company: ${driver.companyName}` : "Owner-driver"} · verified by Rihla</p>
                </div>
              ) : (
                <p className="text-sm text-slate-500">{trip.status === "CANCELLED" ? "Load cancelled." : awaitingTabby ? "Drivers will see this load once the Tabby payment is approved." : "Waiting for a driver. Verified drivers with a matching vehicle can accept your price or bid."}</p>
              )}
            </CardContent>
          </Card>

          <Card data-testid="payment-card">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Payment</CardTitle>
              <SimulatedBadge />
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">{trip.priceMinor !== load.priceMinor ? "Agreed price (bid)" : "Trip price"}</span>
                <span className="font-semibold tabular-nums" data-testid="trip-price">{formatMoney(trip.priceMinor, load.currency)}</span>
              </div>
              {trip.priceMinor !== load.priceMinor && (
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Your posted price</span>
                  <span className="tabular-nums">{formatMoney(load.priceMinor, load.currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Method</span>
                <span className="font-semibold">{load.paymentMethod === "PAY_LATER" ? `Rihla Pay Later · ${load.tenorDays} days` : load.paymentMethod === "TABBY" ? "Tabby (pay in 4)" : "Paid to Rihla"}</span>
              </div>
              {shownCollections.length > 0 && (
                <div className="space-y-2 border-t border-navy-50 pt-3" data-testid="collections">
                  <p className="text-xs font-semibold uppercase text-slate-500">Money received by Rihla</p>
                  {shownCollections.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2">
                      <span>
                        {COLLECTION_SOURCE_LABEL[c.source]}
                        {c.purpose === "AWARD" ? " (higher bid)" : ""} · {formatMoney(c.amountMinor, c.currency)}
                        {c.refundedMinor > 0 && <span className="text-xs text-sky-700"> · {formatMoney(c.refundedMinor, c.currency)} refunded</span>}
                        {c.providerRef && <span className="ms-1 font-mono text-xs text-slate-500">{c.providerRef}</span>}
                      </span>
                      <CollectionStatusChip status={c.status} />
                    </div>
                  ))}
                </div>
              )}
              {drawdown && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Loan</span>
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-xs">{drawdown.lenderLoanRef ?? "…"}</span>
                      <LoanStatusChip status={drawdown.status} raw />
                    </span>
                  </div>
                  {drawdown.status === "REQUESTED" && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Demo Finance Partner is processing the loan request…</p>}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Finance fee</span>
                    <span className="tabular-nums">{formatMoney(drawdown.feeMinor, drawdown.currency, { decimals: true })}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due date</span>
                    <span>{drawdown.dueDate ? formatDate(drawdown.dueDate, actor.timezone) : "Set at delivery"}</span>
                  </div>
                </>
              )}
              {payouts.length > 0 && (
                <div className="space-y-2 border-t border-navy-50 pt-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Paid to driver by Rihla</p>
                  {payouts.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2">
                      <span>
                        Driver payment · {formatMoney(p.amountMinor, p.currency)}
                        {p.lenderTxnRef && <span className="ms-1 font-mono text-xs text-slate-500">{p.lenderTxnRef}</span>}
                      </span>
                      <PayoutStatusChip status={p.status} />
                    </div>
                  ))}
                </div>
              )}
              {cancellable && (
                <div className="border-t border-navy-50 pt-3">
                  <ReasonAction endpoint={`/api/trips/${trip.id}/action`} body={{ action: "CANCEL" }} success="Load cancelled" field="reason" label="Cancel load" placeholder="Reason for cancelling" submitLabel="Cancel load" variant="ghost" />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
