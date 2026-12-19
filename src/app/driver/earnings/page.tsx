import Link from "next/link";
import { requirePageActor } from "@/lib/auth/actor";
import { listTripsForDriver } from "@/modules/trips/service";
import { Card } from "@/components/ui/primitives";
import { PayoutStatusChip, SimulatedBadge, TripStatusChip } from "@/components/status";
import { AutoRefresh, EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortPlace } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earnings" };

export default async function Earnings() {
  const actor = await requirePageActor(["DRIVER"]);
  const t = await getT();
  const trips = (await listTripsForDriver(actor.driverId!)).filter((x) => x.status !== "CANCELLED");
  const paid = trips.flatMap((x) => x.payouts).filter((p) => p.status === "PAID");
  const totals = paid.reduce<Record<string, number>>((acc, p) => ((acc[p.currency] = (acc[p.currency] ?? 0) + p.amountMinor), acc), {});
  return (
    <div className="space-y-4">
      <AutoRefresh ms={4000} />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Earnings</h1>
        <SimulatedBadge />
      </div>
      <Card className="bg-navy-900 p-5 text-white">
        <p className="text-xs uppercase tracking-wide text-navy-100">Paid to you by Demo Finance Partner</p>
        <p className="mt-1 text-3xl font-extrabold tabular-nums">{Object.entries(totals).map(([c, v]) => formatMoney(v, c)).join(" + ") || formatMoney(0, "INR")}</p>
        <p className="mt-1 text-sm text-navy-100">{paid.length} payments · {trips.length} trips</p>
      </Card>
      {trips.length === 0 ? (
        <EmptyState title="No trips yet" body="Accept a load to start earning." />
      ) : (
        trips.map((trip) => {
          const pay = trip.payouts.find((p) => p.stage === "FULL");
          const direct = trip.load.paymentMethod === "DIRECT";
          return (
            <Card key={trip.id} className="space-y-3 p-4" data-testid="earning-trip" data-trip-id={trip.id}>
              <div className="flex items-start justify-between gap-2">
                <Link href={`/driver/trips/${trip.id}`} className="font-semibold">
                  {shortPlace(trip.load.pickupAddress)} → {shortPlace(trip.load.dropAddress)}
                  <span className="block text-xs font-normal text-slate-500">
                    {trip.load.agency.name} · {formatDateTime(trip.acceptedAt ?? trip.createdAt, actor.timezone)}
                  </span>
                </Link>
                <div className="text-end">
                  <p className="font-bold tabular-nums">{formatMoney(trip.load.priceMinor, trip.load.currency)}</p>
                  <TripStatusChip status={trip.status} />
                </div>
              </div>
              {direct ? (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Paid directly by the agency (outside Rihla)</p>
              ) : (
                <div className="rounded-lg bg-navy-50/60 p-3" data-testid="earning-payment">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase text-slate-500">{t("driver.fullPayment")}</p>
                    {pay ? <PayoutStatusChip status={pay.status} /> : <span className="text-xs text-slate-400">Pending</span>}
                  </div>
                  <p className="mt-1 font-semibold tabular-nums">{formatMoney(pay?.amountMinor ?? trip.load.priceMinor, trip.load.currency)}</p>
                  {pay?.status === "PAID" ? (
                    <p className="text-[11px] leading-tight text-slate-500">
                      {t("driver.paidBy")} · <span className="font-mono">{pay.lenderTxnRef}</span> · {formatDateTime(pay.paidAt, actor.timezone)}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500">100% paid after delivery is confirmed</p>
                  )}
                </div>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
