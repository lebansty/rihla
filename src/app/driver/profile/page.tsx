import { requirePageActor } from "@/lib/auth/actor";
import { getDriverById, vehicleChangeRequestsForDriver } from "@/modules/fleet/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { formatDateTime } from "@/lib/format";
import { listDocuments } from "@/modules/documents/service";
import { Alert, Card } from "@/components/ui/primitives";
import { ChangeRequestChip, VerificationChip } from "@/components/status";
import { DocThumb } from "@/components/trip-parts";
import { VehicleChangeForm } from "./form";
import { driverRating, reviewsAbout } from "@/modules/reviews/service";
import { RatingBadge, ReviewList } from "@/components/reviews";

export const dynamic = "force-dynamic";

export default async function DriverProfile({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const actor = await requirePageActor(["DRIVER"]);
  const driver = await getDriverById(actor.driverId!);
  const docs = await listDocuments("DRIVER", actor.driverId!);
  const welcome = (await searchParams).welcome === "1";
  if (!driver) return null;
  const [requests, rating, reviews] = await Promise.all([vehicleChangeRequestsForDriver(driver.id), driverRating(driver.id), reviewsAbout({ driverId: driver.id })]);
  const pending = requests.find((r) => r.status === "PENDING");
  const last = requests[0];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Profile</h1>
        <VerificationChip status={driver.verificationStatus} />
      </div>
      {welcome && <Alert tone="success">Welcome to Rihla! Our team will verify your documents shortly.</Alert>}
      <Card className="p-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Name</dt>
            <dd className="font-semibold">{driver.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Phone</dt>
            <dd className="font-semibold">{actor.phone}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Licence number</dt>
            <dd className="font-mono font-semibold">{driver.licenceNumber}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-slate-500">Company</dt>
            <dd className="font-semibold">{driver.companyName ?? "Owner-driver"}</dd>
          </div>
        </dl>
      </Card>
      <Card className="space-y-3 p-4" data-testid="vehicle-card">
        <p className="font-semibold">Your vehicle</p>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="col-span-2">
            <dt className="text-xs text-slate-500">Vehicle type</dt>
            <dd className="font-semibold">{driver.vehicleType ? vehicleLabel(driver.vehicleType) : "Not set — contact Rihla"}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Vehicle number</dt>
            <dd className="font-mono font-semibold">{driver.vehicleNumber}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Capacity</dt>
            <dd className="font-semibold">{driver.capacityTonnes ? `${driver.capacityTonnes} t` : "—"}</dd>
          </div>
        </dl>
        {last && (
          <div className="rounded-lg border border-navy-100 bg-navy-50/50 p-3 text-sm" data-testid="vehicle-change-status">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Change request: {vehicleLabel(last.vehicleType)} · <span className="font-mono">{last.vehicleNumber}</span></span>
              <ChangeRequestChip status={last.status} />
            </div>
            <p className="mt-1 text-xs text-slate-500">Sent {formatDateTime(last.createdAt, driver.countryCode === "AE" ? "Asia/Dubai" : "Asia/Kolkata")}</p>
            {last.status === "REJECTED" && last.reason && <p className="mt-1 text-sm text-red-700">Reason: {last.reason}</p>}
          </div>
        )}
        <VehicleChangeForm disabled={!!pending} />
        {pending && <p className="text-xs text-slate-500">You can send a new request after Rihla reviews this one.</p>}
      </Card>
      <Card className="p-4">
        <p className="mb-3 font-semibold">Documents</p>
        <div className="grid grid-cols-2 gap-3">
          {docs.map((d) => (
            <DocThumb key={d.id} id={d.id} mimeType={d.mimeType} label={d.kind === "RC" ? "RC document" : "Driving licence"} />
          ))}
        </div>
      </Card>
      <Card className="space-y-2 p-4" data-testid="my-reviews">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">Your rating</p>
          <RatingBadge rating={rating} className="text-sm" />
        </div>
        <ReviewList reviews={reviews.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))} timezone={actor.timezone} />
      </Card>
    </div>
  );
}
