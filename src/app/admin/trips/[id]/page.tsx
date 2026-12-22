import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { AppError } from "@/lib/http";
import { getTripForActor, tripDocuments } from "@/modules/trips/service";
import { auditFor } from "@/modules/admin/service";
import { listBidsForLoad } from "@/modules/marketplace/bids";
import { entriesForRefs } from "@/modules/ledger/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { PageHeader } from "@/components/shell";
import { Alert, Card, CardContent, CardHeader, CardTitle, Table, Td, Th } from "@/components/ui/primitives";
import { BidStatusChip, COLLECTION_SOURCE_LABEL, CollectionStatusChip, LoanStatusChip, PayoutStatusChip, SimulatedBadge, TripStatusChip } from "@/components/status";
import { EventTimeline, StatusStepper } from "@/components/trip-parts";
import { ActionButton, ReasonAction } from "@/components/actions";
import { DocViewer } from "@/components/doc-viewer";
import { AutoRefresh } from "@/components/states";
import { LiveTracking } from "@/components/tracking";
import { formatMoney } from "@/lib/money";
import { formatCargo, formatDate, formatDateTime, shortId, shortPlace } from "@/lib/format";
import { Stars } from "@/components/reviews";
import { isLatLngArray, type LatLng } from "@/lib/geo/geo";

export const dynamic = "force-dynamic";

export default async function AdminTrip({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor(["ADMIN"]);
  const { id } = await params;
  let trip;
  try {
    trip = await getTripForActor(actor, id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  const [docs, audit, ledger, bids] = await Promise.all([
    tripDocuments(trip.id),
    auditFor("Trip", trip.id),
    entriesForRefs([
      ...(trip.drawdown ? [{ refType: "Drawdown", refId: trip.drawdown.id }] : []),
      ...trip.collections.map((c) => ({ refType: "Collection", refId: c.id })),
      { refType: "Trip", refId: trip.id },
      ...trip.payouts.map((p) => ({ refType: "PayoutInstruction", refId: p.id })),
    ]),
    listBidsForLoad(actor, trip.loadId),
  ]);
  const { load, driver, drawdown, payouts, collections } = trip;
  const route: LatLng[] = isLatLngArray(load.routeGeometry) ? load.routeGeometry : [];
  const endpoint = `/api/trips/${trip.id}/action`;

  return (
    <div className="space-y-6">
      <AutoRefresh ms={5000} />
      <Link href="/admin/trips" className="inline-flex items-center gap-1 text-sm text-slate-500">
        <ArrowLeft className="size-4 rtl-flip" /> Trips
      </Link>
      <PageHeader
        title={`Trip #${shortId(trip.id)} · ${shortPlace(load.pickupAddress)} → ${shortPlace(load.dropAddress)}`}
        subtitle={`${load.agency.name} · ${driver?.name ?? "no driver"} · ${load.goodsType} · ${load.weightTonnes} t${formatCargo(load) ? ` · ${formatCargo(load)}` : ""} · ${vehicleLabel(load.vehicleType)} · ${load.deliveryOtpRequired ? "delivery code" : "no delivery code"}`}
        actions={
          <div className="flex flex-wrap items-start gap-2">
            <TripStatusChip status={trip.status} className="px-3 py-1 text-sm" />
          </div>
        }
      />
      <Card className="p-4">
        <StatusStepper status={trip.status} />
      </Card>

      {trip.status === "DELIVERED" && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Delivered {formatDateTime(trip.deliveredAt, actor.timezone)}. Verify the proof of delivery to release the driver&apos;s full payment.</span>
            <ActionButton endpoint={endpoint} body={{ action: "VERIFY_POD" }} variant="success" success="POD verified · driver payment started">
              Verify POD & pay driver
            </ActionButton>
          </div>
        </Alert>
      )}
      {trip.status === "DISPUTED" && (
        <Alert tone="error">
          <p className="mb-2 font-semibold">Dispute: {trip.disputeReason}</p>
          <ReasonAction success="Dispute resolved · driver payment started" endpoint={endpoint} body={{ action: "RESOLVE_DISPUTE" }} field="note" label="Resolve dispute & pay driver" placeholder="Resolution notes, e.g. damage confirmed minor, agency agreed" submitLabel="Resolve" variant="default" tone="success" />
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <LiveTracking tripId={trip.id} status={trip.status} route={route} pickup={[load.pickupLat, load.pickupLng]} drop={[load.dropLat, load.dropLng]} timezone={actor.timezone} height={380} />
          <Card>
            <CardHeader>
              <CardTitle>Photos & proof of delivery</CardTitle>
            </CardHeader>
            <CardContent>{docs.length ? <DocViewer docs={docs.map((d) => ({ id: d.id, mimeType: d.mimeType, label: d.kind === "POD" ? "Proof of delivery" : "Pickup photo" }))} /> : <p className="text-sm text-slate-500">No photos yet.</p>}</CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Ledger entries</CardTitle>
              <SimulatedBadge />
            </CardHeader>
            <Table>
              <thead>
                <tr>
                  <Th>Time</Th>
                  <Th>Account</Th>
                  <Th className="text-end">Debit</Th>
                  <Th className="text-end">Credit</Th>
                  <Th>Memo</Th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(l.createdAt, actor.timezone)}</Td>
                    <Td className="font-mono text-xs">{l.account.split(":")[0]}</Td>
                    <Td className="text-end tabular-nums">{l.debitMinor ? formatMoney(l.debitMinor, l.currency, { decimals: true }) : ""}</Td>
                    <Td className="text-end tabular-nums">{l.creditMinor ? formatMoney(l.creditMinor, l.currency, { decimals: true }) : ""}</Td>
                    <Td className="text-xs text-slate-500">{l.memo}</Td>
                  </tr>
                ))}
                {ledger.length === 0 && (
                  <tr>
                    <Td colSpan={5} className="text-slate-500">
                      No ledger entries (pay-direct trip or not yet financed).
                    </Td>
                  </tr>
                )}
              </tbody>
            </Table>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Money</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Agreed price</span>
                <span className="font-semibold">{formatMoney(trip.priceMinor, load.currency)}</span>
              </div>
              {trip.priceMinor !== load.priceMinor && (
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Posted price</span>
                  <span>{formatMoney(load.priceMinor, load.currency)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Method</span>
                <span>{load.paymentMethod === "PAY_LATER" ? `Pay Later ${load.tenorDays} d` : load.paymentMethod === "TABBY" ? "Tabby" : "Paid to Rihla"}</span>
              </div>
              {collections.map((c) => (
                <div key={c.id} className="flex items-center justify-between border-t border-navy-50 pt-2">
                  <span>
                    {COLLECTION_SOURCE_LABEL[c.source]} {formatMoney(c.amountMinor, c.currency)}
                    <span className="block font-mono text-xs text-slate-500">
                      {c.providerRef ?? "—"} · key {c.idempotencyKey.slice(-18)}
                      {c.refundedMinor > 0 && ` · refunded ${formatMoney(c.refundedMinor, c.currency)}`}
                    </span>
                  </span>
                  <CollectionStatusChip status={c.status} />
                </div>
              ))}
              {drawdown && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Loan {drawdown.lenderLoanRef}</span>
                    <LoanStatusChip status={drawdown.status} raw />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Fee</span>
                    <span>{formatMoney(drawdown.feeMinor, drawdown.currency, { decimals: true })}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Due</span>
                    <span>{formatDate(drawdown.dueDate, actor.timezone)}</span>
                  </div>
                </>
              )}
              {payouts.map((p) => (
                <div key={p.id} className="flex items-center justify-between border-t border-navy-50 pt-2">
                  <span>
                    {p.stage} {formatMoney(p.amountMinor, p.currency)}
                    <span className="block font-mono text-xs text-slate-500">
                      {p.lenderTxnRef ?? "—"} · key {p.idempotencyKey.slice(-14)}
                    </span>
                  </span>
                  <PayoutStatusChip status={p.status} />
                </div>
              ))}
              {["AWAITING_PAYMENT", "POSTED", "ACCEPTED", "AT_PICKUP"].includes(trip.status) && !trip.pickupVerifiedAt && (
                <div className="border-t border-navy-50 pt-3">
                  <ReasonAction success="Trip cancelled" endpoint={endpoint} body={{ action: "CANCEL" }} field="reason" label="Cancel trip" placeholder="Reason" submitLabel="Cancel trip" variant="ghost" />
                </div>
              )}
            </CardContent>
          </Card>
          {bids.length > 0 && (
            <Card data-testid="bid-history">
              <CardHeader>
                <CardTitle>Bids ({bids.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {bids.map((b) => (
                  <div key={b.id} className="flex items-center justify-between gap-2 border-t border-navy-50 pt-2 first:border-0 first:pt-0">
                    <span>
                      {b.driver.name} · <span className="font-semibold tabular-nums">{formatMoney(b.amountMinor, b.currency)}</span>
                      <span className="block text-xs text-slate-500">
                        {formatDateTime(b.createdAt, actor.timezone)}
                        {b.note ? ` · “${b.note}”` : ""}
                      </span>
                    </span>
                    <BidStatusChip status={b.status} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          {trip.reviews.length > 0 && (
            <Card data-testid="admin-reviews">
              <CardHeader>
                <CardTitle>Reviews</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {trip.reviews.map((r) => (
                  <div key={r.id} className="border-t border-navy-50 pt-2 first:border-0 first:pt-0">
                    <p className="flex items-center gap-2">
                      <span className="font-semibold">{r.authorRole === "AGENCY" ? "Agency → driver" : "Driver → agency"}</span> <Stars value={r.rating} />
                    </p>
                    {r.comment && <p className="text-slate-600">“{r.comment}”</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Event timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <EventTimeline events={trip.events} timezone={actor.timezone} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Audit log</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {audit.map((a) => (
                <div key={a.id} className="rounded bg-navy-50/60 px-2 py-1.5">
                  <p className="font-semibold">{a.action}</p>
                  <p className="text-slate-500">
                    {formatDateTime(a.createdAt, actor.timezone)} · by {a.actorUserId ?? "system"}
                  </p>
                  {a.before || a.after ? (
                    <p className="font-mono text-[10px] text-slate-500">
                      {JSON.stringify(a.before)} → {JSON.stringify(a.after)}
                    </p>
                  ) : null}
                </div>
              ))}
              {audit.length === 0 && <p className="text-slate-500">No audit entries.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
