import { requirePageActor } from "@/lib/auth/actor";
import { listOpenLoads } from "@/modules/marketplace/service";
import { activeTripForDriver } from "@/modules/trips/service";
import { getDriverById } from "@/modules/fleet/service";
import { capacityFor, vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { Alert } from "@/components/ui/primitives";
import { AutoRefresh } from "@/components/states";
import { LoadsBoard } from "./board";
import { agencyRatings } from "@/modules/reviews/service";
import { NO_RATING } from "@/modules/reviews/rules";
import { formatCargo } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Available loads" };

export default async function DriverLoads() {
  const actor = await requirePageActor(["DRIVER"]);
  const [loads, driver, active] = await Promise.all([listOpenLoads(actor), getDriverById(actor.driverId!), activeTripForDriver(actor.driverId!)]);
  const ratings = await agencyRatings(loads.map((l) => l.agencyOrgId));
  const blocked =
    actor.verificationStatus !== "VERIFIED"
      ? "Your account is pending verification. You can browse loads but can't accept or bid yet."
      : !driver?.vehicleType
        ? "Your vehicle type is not set — contact Rihla."
        : !driver.available
          ? "Turn on 'Available for loads' on the Home tab to accept loads."
          : active
            ? "Finish your current trip before taking another load."
            : null;

  return (
    <div className="space-y-4">
      <AutoRefresh ms={8000} />
      <div>
        <h1 className="text-2xl font-bold">Available loads</h1>
        {driver?.vehicleType && (
          <p className="mt-1 text-sm text-slate-600" data-testid="vehicle-filter">
            Loads your {vehicleLabel(driver.vehicleType)} can carry · up to {capacityFor(driver.vehicleType)} t
          </p>
        )}
      </div>
      {blocked && <Alert tone="warn">{blocked}</Alert>}
      <LoadsBoard
        canAccept={!blocked}
        timezone={actor.timezone}
        loads={loads.map((l) => ({
          id: l.id,
          pickupAddress: l.pickupAddress,
          dropAddress: l.dropAddress,
          pickup: [l.pickupLat, l.pickupLng],
          drop: [l.dropLat, l.dropLng],
          pickupWindowStart: l.pickupWindowStart.toISOString(),
          weightTonnes: l.weightTonnes,
          goodsType: l.goodsType,
          vehicleType: l.vehicleType,
          priceMinor: l.priceMinor,
          currency: l.currency,
          distanceMeters: l.distanceMeters,
          durationSeconds: l.durationSeconds,
          agency: l.agency.name,
          agencyRating: ratings.get(l.agencyOrgId) ?? NO_RATING,
          cargo: formatCargo(l),
          deliveryOtpRequired: l.deliveryOtpRequired,
          payLater: l.paymentMethod === "PAY_LATER",
          openBids: l._count.bids,
          myBid: l.bids[0] ?? null,
        }))}
      />
    </div>
  );
}
