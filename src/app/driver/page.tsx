import Link from "next/link";
import { ArrowRight, Package, Truck } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { activeTripForDriver } from "@/modules/trips/service";
import { myBids } from "@/modules/marketplace/bids";
import { getDriverById } from "@/modules/fleet/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/primitives";
import { BidStatusChip, TripStatusChip, VerificationChip } from "@/components/status";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortPlace } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { AvailabilityToggle } from "./availability-toggle";

export const dynamic = "force-dynamic";

export default async function DriverHome() {
  const actor = await requirePageActor(["DRIVER"]);
  const t = await getT();
  const [driver, trip, bids] = await Promise.all([getDriverById(actor.driverId!), activeTripForDriver(actor.driverId!), myBids(actor)]);
  const recentBids = bids.filter((b) => b.status !== "WITHDRAWN").slice(0, 5);
  const verified = actor.verificationStatus === "VERIFIED";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Hi, {actor.name.split(" ")[0]}</h1>
          <p className="text-sm text-slate-500">
            {driver?.vehicleNumber} · {vehicleLabel(driver?.vehicleType)} {driver?.capacityTonnes ? `· ${driver.capacityTonnes} t` : ""}
          </p>
        </div>
        <VerificationChip status={actor.verificationStatus} />
      </div>

      {!verified && (
        <Alert tone={actor.verificationStatus === "REJECTED" ? "error" : "warn"}>
          <strong>{actor.verificationStatus === "REJECTED" ? t("common.rejected") : t("common.pendingVerification")}.</strong> {t("common.pendingVerificationBody")}
          {driver?.rejectionReason && <p className="mt-1">Reason: {driver.rejectionReason}</p>}
        </Alert>
      )}
      {!driver?.vehicleType && (
        <Alert tone="warn">
          Your vehicle type is not set, so you can&apos;t take loads yet. Contact Rihla or{" "}
          <Link href="/driver/profile" className="font-semibold underline">
            request a vehicle change
          </Link>
        </Alert>
      )}

      <AvailabilityToggle initial={driver?.available ?? false} disabled={!verified} />

      {trip ? (
        <Card className="overflow-hidden border-2 border-brand-500">
          <div className="flex items-center justify-between bg-brand-500 px-4 py-2 text-white">
            <span className="flex items-center gap-2 font-semibold">
              <Truck className="size-5" /> {t("driver.currentTrip")}
            </span>
            <TripStatusChip status={trip.status} className="bg-white" />
          </div>
          <div className="space-y-1 p-4">
            <p className="text-xl font-bold">
              {shortPlace(trip.load.pickupAddress)} → {shortPlace(trip.load.dropAddress)}
            </p>
            <p className="text-sm text-slate-500">
              {trip.load.goodsType} · {trip.load.weightTonnes} t · pickup {formatDateTime(trip.load.pickupWindowStart, actor.timezone)}
            </p>
            <p className="text-lg font-semibold tabular-nums">{formatMoney(trip.priceMinor, trip.load.currency)}</p>
            <Button asChild size="xl" variant="brand" className="mt-3">
              <Link href={`/driver/trips/${trip.id}`} data-testid="open-current-trip">
                Open trip <ArrowRight className="rtl-flip" />
              </Link>
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="p-5 text-center">
          <Package className="mx-auto size-10 text-slate-300" />
          <p className="mt-2 font-semibold">No active trip</p>
          <p className="text-sm text-slate-500">Find a load that matches your vehicle — accept the price or place a bid.</p>
          <Button asChild size="xl" className="mt-4">
            <Link href="/driver/loads">See available loads</Link>
          </Button>
        </Card>
      )}
      {recentBids.length > 0 && (
        <Card className="space-y-2 p-4" data-testid="my-bids">
          <p className="font-semibold">My bids</p>
          {recentBids.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-2 border-t border-navy-50 pt-2 text-sm first:border-0 first:pt-0">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {shortPlace(b.load.pickupAddress)} → {shortPlace(b.load.dropAddress)}
                </p>
                <p className="text-xs text-slate-500">
                  {b.load.agency.name} · your bid <span className="font-semibold tabular-nums">{formatMoney(b.amountMinor, b.currency)}</span> (asked {formatMoney(b.load.priceMinor, b.load.currency)})
                </p>
              </div>
              {b.status === "AWARDED" && b.load.trip ? (
                <Link href={`/driver/trips/${b.load.trip.id}`} className="shrink-0">
                  <BidStatusChip status={b.status} />
                </Link>
              ) : (
                <BidStatusChip status={b.status} />
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
