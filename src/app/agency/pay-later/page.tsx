import Link from "next/link";
import { requirePageActor } from "@/lib/auth/actor";
import { drawdownsForOrg, getCreditSummary } from "@/modules/credit/service";
import { PageHeader } from "@/components/shell";
import { Card, Table, Td, Th } from "@/components/ui/primitives";
import { LoanStatusChip, SimulatedBadge } from "@/components/status";
import { ActionButton } from "@/components/actions";
import { AutoRefresh, EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { daysUntil, formatDate, shortPlace } from "@/lib/format";
import { CreditCard } from "../credit-card";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pay Later" };

export default async function PayLaterPage() {
  const actor = await requirePageActor(["AGENCY"]);
  const [summary, loans] = await Promise.all([getCreditSummary(actor.orgId!), drawdownsForOrg(actor.orgId!)]);
  const visible = loans.filter((l) => !["REJECTED"].includes(l.status));
  return (
    <div className="space-y-6">
      <AutoRefresh ms={5000} />
      <PageHeader title="Rihla Pay Later" subtitle="Each financed trip, what you owe Demo Finance Partner, and when." actions={<SimulatedBadge />} />
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <CreditCard summary={summary} />
        <Card className="p-5 text-sm text-slate-600">
          <p className="font-semibold text-navy-900">How it works</p>
          <ol className="mt-2 list-decimal space-y-1 ps-5">
            <li>When a driver accepts your Pay Later load, Demo Finance Partner approves a loan for the trip price.</li>
            <li>Once delivery is confirmed, the finance partner pays the freight to Rihla and Rihla pays the driver. Nothing is paid at pickup.</li>
            <li>You repay the finance partner the trip price plus the finance fee by the due date (delivery date + tenor).</li>
            <li>When you repay, your available credit is restored.</li>
          </ol>
        </Card>
      </div>
      {visible.length === 0 ? (
        <EmptyState title="No financed trips yet" body="Choose Rihla Pay Later when you post a load." />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Trip</Th>
                <Th className="text-end">Amount</Th>
                <Th className="text-end">Finance fee</Th>
                <Th className="text-end">Total</Th>
                <Th>Due date</Th>
                <Th>Status</Th>
                <Th>Repayment</Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((l) => {
                const repayable = ["DRIVER_PAID", "DUE", "OVERDUE"].includes(l.status);
                const d = l.dueDate ? daysUntil(l.dueDate) : null;
                return (
                  <tr key={l.id} data-testid="loan-row" data-trip={l.trip.loadId}>
                    <Td>
                      <Link href={`/agency/loads/${l.trip.loadId}`} className="font-semibold hover:text-brand-700">
                        {shortPlace(l.trip.load.pickupAddress)} → {shortPlace(l.trip.load.dropAddress)}
                      </Link>
                      <p className="font-mono text-xs text-slate-500">
                        {l.lenderLoanRef} · {l.tenorDays} days
                      </p>
                    </Td>
                    <Td className="text-end tabular-nums">{formatMoney(l.principalMinor, l.currency)}</Td>
                    <Td className="text-end tabular-nums">
                      {formatMoney(l.feeMinor, l.currency, { decimals: true })}
                      <p className="text-xs text-slate-500">{(l.feeBps / 100).toFixed(2)}%</p>
                    </Td>
                    <Td className="text-end font-semibold tabular-nums">{formatMoney(l.principalMinor + l.feeMinor, l.currency, { decimals: true })}</Td>
                    <Td className="whitespace-nowrap">
                      {l.dueDate ? formatDate(l.dueDate, actor.timezone) : <span className="text-slate-400">at delivery</span>}
                      {d !== null && l.status !== "REPAID" && <p className={d < 0 ? "text-xs text-red-600" : "text-xs text-slate-500"}>{d < 0 ? `${-d} d overdue` : `in ${d} d`}</p>}
                    </Td>
                    <Td>
                      <LoanStatusChip status={l.status} />
                    </Td>
                    <Td>
                      {repayable ? (
                        <ActionButton success="Repaid · thank you" endpoint="/api/credit/repay" body={{ drawdownId: l.id }} size="sm" variant="brand" confirm={`Repay ${formatMoney(l.principalMinor + l.feeMinor, l.currency, { decimals: true })} to Demo Finance Partner? (simulated)`} data-testid="repay-now">
                          Repay now (simulated)
                        </ActionButton>
                      ) : l.status === "REPAID" ? (
                        <span className="text-xs text-slate-500">
                          {formatDate(l.repaidAt, actor.timezone)}
                          <br />
                          <span className="font-mono">{l.repayments[0]?.reference}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">after delivery</span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
