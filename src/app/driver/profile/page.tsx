import { requirePageActor } from "@/lib/auth/actor";
import { getDriverById } from "@/modules/fleet/service";
import { listDocuments } from "@/modules/documents/service";
import { Alert, Card } from "@/components/ui/primitives";
import { VerificationChip } from "@/components/status";
import { DocThumb } from "@/components/trip-parts";
import { ProfileForm } from "./form";

export const dynamic = "force-dynamic";

export default async function DriverProfile({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const actor = await requirePageActor(["DRIVER"]);
  const driver = await getDriverById(actor.driverId!);
  const docs = await listDocuments("DRIVER", actor.driverId!);
  const welcome = (await searchParams).welcome === "1";
  if (!driver) return null;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Profile</h1>
        <VerificationChip status={driver.verificationStatus} />
      </div>
      {welcome && <Alert tone="success">Welcome to Rihla! Add your truck type and capacity below. Our team will verify your documents shortly.</Alert>}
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
            <dt className="text-xs text-slate-500">RC number</dt>
            <dd className="font-mono font-semibold">{driver.rcNumber}</dd>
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
      <ProfileForm truckType={driver.truckType} capacityTonnes={driver.capacityTonnes} />
      <Card className="p-4">
        <p className="mb-3 font-semibold">Documents</p>
        <div className="grid grid-cols-2 gap-3">
          {docs.map((d) => (
            <DocThumb key={d.id} id={d.id} mimeType={d.mimeType} label={d.kind === "RC" ? "RC document" : "Driving licence"} />
          ))}
        </div>
      </Card>
    </div>
  );
}
