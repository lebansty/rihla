import { investorMetrics } from "@/modules/admin/service";
import { Badge, Card, CardContent, CardHeader, CardTitle, Stat } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";
import { TripsPerWeekChart } from "./investor-chart";

export async function InvestorDashboard() {
  const m = await investorMetrics();
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="bg-amber-100 text-amber-900">Demo data</Badge>
        <span className="text-xs text-slate-500">All figures in {m.currency}; GCC trips converted at a fixed demo FX rate. Payments are simulated.</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="investor-stats">
        <Stat label="Total trips" value={m.totalTrips} sub={`${m.completedTrips} completed`} />
        <Stat label="GMV (freight value)" value={formatMoney(m.gmvMinor, m.currency, { compact: true })} sub="All accepted trips" />
        <Stat label="Pay Later volume" value={formatMoney(m.payLaterVolumeMinor, m.currency, { compact: true })} sub={`${pct(m.payLaterShare)} of GMV financed`} />
        <Stat label="Credit outstanding" value={formatMoney(m.creditOutstandingMinor, m.currency, { compact: true })} sub="Principal + fees not yet repaid" />
        <Stat label="On-time repayment" value={pct(m.onTimeRepaymentRate)} sub="Repaid on or before due date" />
        <Stat label="Delivery → driver paid" value={m.avgDeliveryToPayoutHours === null ? "—" : `${m.avgDeliveryToPayoutHours.toFixed(1)} h`} sub="Average time to full payout" />
        <Stat label="Active trucks" value={m.activeTrucks} sub="On a trip right now" />
        <Stat label="Network" value={`${m.verifiedAgencies} / ${m.verifiedDrivers}`} sub="Verified agencies / drivers" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Trips per week</CardTitle>
          </CardHeader>
          <CardContent>
            <TripsPerWeekChart data={m.tripsPerWeek} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Top corridors</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {m.corridors.slice(0, 6).map((c) => {
              const max = m.corridors[0]?.trips || 1;
              return (
                <div key={c.name}>
                  <div className="flex justify-between text-sm">
                    <span>{c.name}</span>
                    <span className="font-semibold tabular-nums">{c.trips}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-navy-50">
                    <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(c.trips / max) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
