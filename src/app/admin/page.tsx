import { requirePageActor } from "@/lib/auth/actor";
import { verificationQueue } from "@/modules/admin/service";
import { pendingVehicleChangeRequests } from "@/modules/fleet/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { PageHeader } from "@/components/shell";
import { Card } from "@/components/ui/primitives";
import { ActionButton, ReasonAction } from "@/components/actions";
import { DocViewer } from "@/components/doc-viewer";
import { EmptyState } from "@/components/states";
import { formatDateTime } from "@/lib/format";
import { ResetDemoButton } from "./reset-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Verification queue" };

const DOC_LABELS: Record<string, string> = { VAT_CERT: "VAT certificate", REG_CERT: "Registration certificate", RC: "RC document", LICENCE: "Driving licence" };

export default async function VerificationPage() {
  const actor = await requirePageActor(["ADMIN"]);
  const [q, changes] = await Promise.all([verificationQueue(), pendingVehicleChangeRequests()]);
  const demo = process.env.DEMO_MODE !== "false";
  return (
    <div className="space-y-8">
      <PageHeader title="Verification queue" subtitle={`${q.agencies.length + q.drivers.length + changes.length} waiting for review`} actions={demo ? <ResetDemoButton /> : null} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Agencies</h2>
        {q.agencies.length === 0 && <EmptyState title="No agencies waiting" />}
        {q.agencies.map((o) => (
          <Card key={o.id} className="space-y-4 p-5" data-testid="verify-agency">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{o.name}</p>
                <p className="text-sm text-slate-500">
                  VAT {o.vatNumber} · Reg {o.companyRegNumber} · {o.companyPhone} · {o.countryCode}
                </p>
                <p className="text-sm text-slate-500">
                  Contact: {o.memberships[0]?.user.name} · {o.memberships[0]?.user.phone} · applied {formatDateTime(o.createdAt, actor.timezone)}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ActionButton endpoint="/api/admin/verify" body={{ subject: "AGENCY", id: o.id, decision: "APPROVE" }} variant="success" success="Agency approved">
                  Approve
                </ActionButton>
                <ReasonAction success="Agency rejected" endpoint="/api/admin/verify" body={{ subject: "AGENCY", id: o.id, decision: "REJECT" }} field="reason" label="Reject" placeholder="Reason, e.g. VAT certificate is unreadable" submitLabel="Reject" />
              </div>
            </div>
            <DocViewer docs={o.documents.map((d) => ({ id: d.id, mimeType: d.mimeType, label: DOC_LABELS[d.kind] ?? d.kind }))} />
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Drivers</h2>
        {q.drivers.length === 0 && <EmptyState title="No drivers waiting" />}
        {q.drivers.map((d) => (
          <Card key={d.id} className="space-y-4 p-5" data-testid="verify-driver">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{d.name}</p>
                <p className="text-sm text-slate-500">
                  {vehicleLabel(d.vehicleType)} · <span className="font-mono">{d.vehicleNumber}</span> · Licence <span className="font-mono">{d.licenceNumber}</span> · {d.user.phone}
                </p>
                <p className="text-sm text-slate-500">
                  {d.companyName ? `Company: ${d.companyName}` : "Owner-driver"} · applied {formatDateTime(d.createdAt, actor.timezone)}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ActionButton endpoint="/api/admin/verify" body={{ subject: "DRIVER", id: d.id, decision: "APPROVE" }} variant="success" success="Driver approved" data-testid="approve-driver">
                  Approve
                </ActionButton>
                <ReasonAction success="Driver rejected" endpoint="/api/admin/verify" body={{ subject: "DRIVER", id: d.id, decision: "REJECT" }} field="reason" label="Reject" placeholder="Reason, e.g. RC photo is blurred" submitLabel="Reject" />
              </div>
            </div>
            <DocViewer docs={d.documents.map((doc) => ({ id: doc.id, mimeType: doc.mimeType, label: DOC_LABELS[doc.kind] ?? doc.kind }))} />
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Vehicle change requests</h2>
        {changes.length === 0 && <EmptyState title="No vehicle changes waiting" />}
        {changes.map((c) => (
          <Card key={c.id} className="space-y-4 p-5" data-testid="vehicle-change-request">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{c.driver.name}</p>
                <p className="text-sm text-slate-500">
                  {c.driver.user.phone} · asked {formatDateTime(c.createdAt, actor.timezone)}
                </p>
                <p className="mt-2 text-sm">
                  <span className="text-slate-500">Now:</span> {vehicleLabel(c.driver.vehicleType)} · <span className="font-mono">{c.driver.vehicleNumber}</span>
                </p>
                <p className="text-sm font-semibold">
                  <span className="font-normal text-slate-500">Wants:</span> {vehicleLabel(c.vehicleType)} · <span className="font-mono">{c.vehicleNumber}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ActionButton endpoint={`/api/admin/vehicle-change/${c.id}`} body={{ decision: "APPROVE" }} variant="success" success="Vehicle change approved" data-testid="approve-vehicle-change">
                  Approve
                </ActionButton>
                <ReasonAction success="Vehicle change rejected" endpoint={`/api/admin/vehicle-change/${c.id}`} body={{ decision: "REJECT" }} field="reason" label="Reject" placeholder="Reason, e.g. number on the RC does not match" submitLabel="Reject" />
              </div>
            </div>
            {c.document && <DocViewer docs={[{ id: c.document.id, mimeType: c.document.mimeType, label: "New RC document" }]} />}
          </Card>
        ))}
      </section>
    </div>
  );
}
