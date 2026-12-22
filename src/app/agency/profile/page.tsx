import { requirePageActor } from "@/lib/auth/actor";
import { getOrganization, listClearingAgents } from "@/modules/identity/service";
import { listDocuments } from "@/modules/documents/service";
import { PageHeader } from "@/components/shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { VerificationChip } from "@/components/status";
import { DocThumb } from "@/components/trip-parts";
import { formatDate } from "@/lib/format";

import { agencyRating, reviewsAbout } from "@/modules/reviews/service";
import { RatingBadge, ReviewList } from "@/components/reviews";
import { ClearingAgentsManager } from "@/components/clearing-agents";
import { DIAL_CODES } from "@/lib/phone";

export const dynamic = "force-dynamic";

const DOC_LABEL: Record<string, string> = { VAT_CERT: "VAT certificate", REG_CERT: "Company registration certificate" };

export default async function AgencyProfile() {
  const actor = await requirePageActor(["AGENCY"]);
  const org = await getOrganization(actor.orgId!);
  if (!org) return null;
  const [docs, agents, rating, reviews] = await Promise.all([listDocuments("ORGANIZATION", org.id), listClearingAgents(org.id), agencyRating(org.id), reviewsAbout({ orgId: org.id })]);
  const dial = DIAL_CODES.find((d) => d.country === org.countryCode)?.dial ?? "+91";
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Company profile" actions={<VerificationChip status={org.verificationStatus} />} />
      {org.verificationStatus === "REJECTED" && org.rejectionReason && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-800">Rejected: {org.rejectionReason}. Contact Rihla support to resubmit.</Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{org.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["VAT number", org.vatNumber],
              ["Company registration number", org.companyRegNumber],
              ["Company phone", org.companyPhone],
              ["Contact (login)", `${actor.name} · ${actor.phone}`],
              ["Country", org.countryCode],
              ["Verified", org.verifiedAt ? formatDate(org.verifiedAt, actor.timezone) : "—"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Clearing agents</CardTitle>
        </CardHeader>
        <CardContent>
          <ClearingAgentsManager agents={agents.map((a) => ({ id: a.id, name: a.name, phone: a.phone }))} defaultDial={dial} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Reviews from drivers</CardTitle>
          <RatingBadge rating={rating} className="text-sm" />
        </CardHeader>
        <CardContent>
          <ReviewList reviews={reviews.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))} timezone={actor.timezone} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {docs.map((d) => (
            <div key={d.id}>
              <DocThumb id={d.id} mimeType={d.mimeType} label={DOC_LABEL[d.kind] ?? d.kind} />
              <p className="mt-1 text-xs text-slate-500">{d.verifiedAt ? `Verified ${formatDate(d.verifiedAt, actor.timezone)}` : "Awaiting review"}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
