import { requirePageActor } from "@/lib/auth/actor";
import { verificationQueue } from "@/modules/admin/service";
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
  const q = await verificationQueue();
  const demo = process.env.DEMO_MODE !== "false";
  return (
    <div className="space-y-8">
      <PageHeader title="Verification queue" subtitle={`${q.agencies.length + q.drivers.length} waiting for review`} actions={demo ? <ResetDemoButton /> : null} />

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
                <ActionButton endpoint="/api/admin/verify" body={{ subject: "AGENCY", id: o.id, decision: "APPROVE" }} variant="success">
                  Approve
                </ActionButton>
                <ReasonAction endpoint="/api/admin/verify" body={{ subject: "AGENCY", id: o.id, decision: "REJECT" }} field="reason" label="Reject" placeholder="Reason, e.g. VAT certificate is unreadable" submitLabel="Reject" />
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
                  RC <span className="font-mono">{d.rcNumber}</span> · Licence <span className="font-mono">{d.licenceNumber}</span> · {d.user.phone}
                </p>
                <p className="text-sm text-slate-500">
                  {d.companyName ? `Company: ${d.companyName}` : "Owner-driver"} · applied {formatDateTime(d.createdAt, actor.timezone)}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ActionButton endpoint="/api/admin/verify" body={{ subject: "DRIVER", id: d.id, decision: "APPROVE" }} variant="success" data-testid="approve-driver">
                  Approve
                </ActionButton>
                <ReasonAction endpoint="/api/admin/verify" body={{ subject: "DRIVER", id: d.id, decision: "REJECT" }} field="reason" label="Reject" placeholder="Reason, e.g. RC photo is blurred" submitLabel="Reject" />
              </div>
            </div>
            <DocViewer docs={d.documents.map((doc) => ({ id: doc.id, mimeType: doc.mimeType, label: DOC_LABELS[doc.kind] ?? doc.kind }))} />
          </Card>
        ))}
      </section>
    </div>
  );
}
