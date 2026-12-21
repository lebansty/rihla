import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { getCreditSummary, drawdownsForOrg } from "@/modules/credit/service";
import { listTripsForAgency } from "@/modules/trips/service";
import { PageHeader } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Alert, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { LoanStatusChip, TripStatusChip } from "@/components/status";
import { AutoRefresh, EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { daysUntil, formatDate, formatDateTime, shortPlace } from "@/lib/format";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { getT } from "@/lib/i18n/server";
import { CreditCard } from "./credit-card";

export const dynamic = "force-dynamic";

export default async function AgencyDashboard() {
  const actor = await requirePageActor(["AGENCY"]);
  const t = await getT();
  const [summary, trips, loans] = await Promise.all([getCreditSummary(actor.orgId!), listTripsForAgency(actor.orgId!), drawdownsForOrg(actor.orgId!)]);
  const active = trips.filter((x) => ["POSTED", "ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP", "DELIVERED", "DISPUTED"].includes(x.status));
  const upcoming = loans.filter((l) => ["DRIVER_PAID", "DUE", "OVERDUE", "APPROVED"].includes(l.status)).sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));
  const verified = actor.verificationStatus === "VERIFIED";

  return (
    <div className="space-y-6">
      <AutoRefresh ms={4000} />
      <PageHeader
        title={`Welcome, ${actor.name.split(" ")[0]}`}
        subtitle={actor.orgName}
        actions={
          verified ? (
            <Button asChild variant="brand" size="lg">
              <Link href="/agency/post">
                <Plus /> {t("nav.postLoad")}
              </Link>
            </Button>
          ) : null
        }
      />
      {!verified && (
        <Alert tone={actor.verificationStatus === "REJECTED" ? "error" : "warn"}>
          <strong>{actor.verificationStatus === "REJECTED" ? t("common.rejected") : t("common.pendingVerification")}.</strong> {t("common.pendingVerificationBody")}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-6">
          <CreditCard summary={summary} />
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>{t("agency.upcomingRepayments")}</CardTitle>
              <Link href="/agency/pay-later" className="text-sm font-semibold text-brand-700">
                All
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {upcoming.length === 0 && <p className="text-sm text-slate-500">No repayments due.</p>}
              {upcoming.slice(0, 5).map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-navy-50/60 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{formatMoney(l.principalMinor + l.feeMinor, l.currency)}</p>
                    <p className="truncate text-xs text-slate-500">
                      {shortPlace(l.trip.load.pickupAddress)} → {shortPlace(l.trip.load.dropAddress)} · {l.dueDate ? `due ${formatDate(l.dueDate, actor.timezone)}${daysUntil(l.dueDate) >= 0 ? ` (${daysUntil(l.dueDate)} d)` : ""}` : "due date set at delivery"}
                    </p>
                  </div>
                  <LoanStatusChip status={l.status} />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>{t("agency.activeTrips")}</CardTitle>
            <Link href="/agency/loads" className="text-sm font-semibold text-brand-700">
              All loads
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {active.length === 0 ? (
              <EmptyState title="No active trips" body="Post a load and verified drivers nearby will see it instantly." />
            ) : (
              active.map((trip) => (
                <Link key={trip.id} href={`/agency/loads/${trip.loadId}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-navy-100 p-3 transition hover:border-brand-400 hover:bg-brand-50/30" data-testid="active-trip">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {shortPlace(trip.load.pickupAddress)} → {shortPlace(trip.load.dropAddress)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {trip.load.goodsType} · {trip.load.weightTonnes} t · {vehicleLabel(trip.load.vehicleType)} · {trip.driver ? trip.driver.name : `pickup ${formatDateTime(trip.load.pickupWindowStart, actor.timezone)}`}
                    </p>
                  </div>
                  <div className="text-end">
                    <p className="font-semibold tabular-nums">{formatMoney(trip.load.priceMinor, trip.load.currency)}</p>
                    <p className="text-xs text-slate-500">{trip.load.paymentMethod === "PAY_LATER" ? `Pay Later · ${trip.load.tenorDays} d` : "Paid directly"}</p>
                  </div>
                  <TripStatusChip status={trip.status} />
                  <ArrowRight className="size-4 text-slate-400 rtl-flip" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
