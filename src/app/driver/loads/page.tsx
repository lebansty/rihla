import Link from "next/link";
import { requirePageActor } from "@/lib/auth/actor";
import { listOpenLoads } from "@/modules/marketplace/service";
import { activeTripForDriver } from "@/modules/trips/service";
import { getDriverById } from "@/modules/fleet/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { Alert } from "@/components/ui/primitives";
import { AutoRefresh } from "@/components/states";
import { cn } from "@/lib/utils";
import { LoadsBoard } from "./board";

export const dynamic = "force-dynamic";
export const metadata = { title: "Available loads" };

export default async function DriverLoads({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const actor = await requirePageActor(["DRIVER"]);
  const all = (await searchParams).all === "1";
  const [loads, driver, active] = await Promise.all([listOpenLoads(actor, { all }), getDriverById(actor.driverId!), activeTripForDriver(actor.driverId!)]);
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
        <div className="mt-2 inline-flex rounded-lg bg-navy-50 p-1 text-sm">
          <Link href="/driver/loads" className={cn("rounded-md px-3 py-1.5 font-semibold", !all && "bg-white shadow")}>
            For my vehicle ({vehicleLabel(driver?.vehicleType)})
          </Link>
          <Link href="/driver/loads?all=1" className={cn("rounded-md px-3 py-1.5 font-semibold", all && "bg-white shadow")}>
            All vehicles
          </Link>
        </div>
      </div>
      {blocked && <Alert tone="warn">{blocked}</Alert>}
      <LoadsBoard
        canAccept={!blocked}
        timezone={actor.timezone}
        myTruck={driver?.vehicleType ?? null}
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
          payLater: l.paymentMethod === "PAY_LATER",
          openBids: l._count.bids,
          myBid: l.bids[0] ?? null,
        }))}
      />
    </div>
  );
}
