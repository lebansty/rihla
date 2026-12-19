import { Card, CardContent, CardHeader, CardTitle, Progress } from "@/components/ui/primitives";
import { SimulatedBadge } from "@/components/status";
import { formatMoney } from "@/lib/money";
import type { CreditSummary } from "@/modules/credit/math";

export function CreditCard({ summary }: { summary: (CreditSummary & { currency: string; allowedTenors: number[] }) | null }) {
  if (!summary)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pay Later credit</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-500">Rihla Pay Later is not enabled yet. Once your company is verified, our team sets your credit limit.</CardContent>
      </Card>
    );
  const pct = summary.utilisationPct;
  return (
    <Card data-testid="credit-card">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Pay Later credit</CardTitle>
          <p className="text-xs text-slate-500">Financed by Demo Finance Partner · tenors {summary.allowedTenors.join(" / ")} days</p>
        </div>
        <SimulatedBadge />
      </CardHeader>
      <CardContent>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Available</p>
        <p className="text-3xl font-bold tabular-nums text-navy-900" data-testid="credit-available">
          {formatMoney(summary.availableMinor, summary.currency)}
        </p>
        <Progress value={pct} className="mt-3" tone={pct > 90 ? "red" : pct > 70 ? "amber" : "brand"} />
        <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div>
            <p className="text-xs text-slate-500">Limit</p>
            <p className="font-semibold tabular-nums">{formatMoney(summary.limitMinor, summary.currency)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Used</p>
            <p className="font-semibold tabular-nums" data-testid="credit-used">
              {formatMoney(summary.usedMinor, summary.currency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Reserved</p>
            <p className="font-semibold tabular-nums">{formatMoney(summary.reservedMinor, summary.currency)}</p>
          </div>
        </div>
        {summary.reservedMinor > 0 && <p className="mt-2 text-xs text-slate-500">Reserved = Pay Later loads waiting for a driver or for the finance partner&apos;s approval.</p>}
      </CardContent>
    </Card>
  );
}
