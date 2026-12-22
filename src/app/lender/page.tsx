import { requirePageActor } from "@/lib/auth/actor";
import { listDrawdowns, portfolio } from "@/modules/credit/service";
import { listDisbursements } from "@/modules/payments/collections";
import { PageHeader } from "@/components/shell";
import { Card, CardHeader, CardTitle, Stat, Table, Td, Th } from "@/components/ui/primitives";
import { CollectionStatusChip, LoanStatusChip, SimulatedBadge } from "@/components/status";
import { ActionButton, ReasonAction } from "@/components/actions";
import { AutoRefresh, EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, shortPlace } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Finance desk" };

const fmtByCcy = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => formatMoney(v, c, { compact: true })).join(" + ") || "—";

export default async function LenderPage() {
  const actor = await requirePageActor(["LENDER"]);
  const tz = actor.timezone;
  const [p, requests, disbursements] = await Promise.all([portfolio(), listDrawdowns(), listDisbursements()]);
  const pending = requests.filter((d) => d.status === "REQUESTED");
  const recent = requests.filter((d) => d.status !== "REQUESTED").slice(0, 25);
  const openDisb = disbursements.filter((x) => x.status !== "RECEIVED");
  const doneDisb = disbursements.filter((x) => x.status === "RECEIVED").slice(0, 25);
  const demo = process.env.DEMO_MODE !== "false";

  return (
    <div className="space-y-6">
      <AutoRefresh ms={3000} />
      <PageHeader title="Demo Finance Partner" subtitle={demo ? "Demo mode: loans within limit auto-approve after ~2 s and disbursements to Rihla complete after ~3 s. Use the buttons to act manually." : "Approve loans and disburse the freight to Rihla after delivery."} actions={<SimulatedBadge />} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Loans outstanding" value={fmtByCcy(p.outstanding.byCurrency)} sub={`${p.outstanding.count} loans`} />
        <Stat label="Due this week" value={fmtByCcy(p.dueThisWeek.byCurrency)} sub={`${p.dueThisWeek.count} loans`} />
        <Stat label="Overdue" value={fmtByCcy(p.overdue.byCurrency)} sub={`${p.overdue.count} loans`} />
        <Stat label="Repaid" value={fmtByCcy(p.repaid.byCurrency)} sub={`${p.repaid.count} loans`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Incoming loan requests</CardTitle>
        </CardHeader>
        {pending.length === 0 ? (
          <div className="p-5 pt-0">
            <EmptyState title="No loan requests waiting" body="A request appears here when a driver accepts a Pay Later load." />
          </div>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Requested</Th>
                <Th>Agency</Th>
                <Th>Trip</Th>
                <Th className="text-end">Amount</Th>
                <Th>Tenor</Th>
                <Th>Action</Th>
              </tr>
            </thead>
            <tbody>
              {pending.map((d) => (
                <tr key={d.id} data-testid="loan-request">
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(d.createdAt, tz)}</Td>
                  <Td>{d.creditLine.org.name}</Td>
                  <Td>
                    {shortPlace(d.trip.load.pickupAddress)} → {shortPlace(d.trip.load.dropAddress)}
                  </Td>
                  <Td className="text-end tabular-nums">{formatMoney(d.principalMinor, d.currency)}</Td>
                  <Td>{d.tenorDays} d</Td>
                  <Td>
                    <div className="flex flex-wrap items-start gap-2">
                      {d.autoProcessAt && <span className="flex items-center gap-1 text-xs text-amber-700"><span className="size-3 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" /> processing</span>}
                      <ActionButton endpoint={`/api/lender/drawdowns/${d.id}`} body={{ action: "APPROVE" }} size="sm" variant="success" success="Drawdown approved">
                        Approve
                      </ActionButton>
                      <ReasonAction endpoint={`/api/lender/drawdowns/${d.id}`} body={{ action: "REJECT" }} success="Drawdown rejected" field="reason" label="Reject" placeholder="Reason" submitLabel="Reject" />
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card data-testid="disbursement-requests">
        <CardHeader>
          <CardTitle>Disbursement requests from Rihla</CardTitle>
          <p className="text-sm text-slate-500">After delivery is confirmed, pay the freight (the loan principal) to Rihla. Rihla then pays the driver.</p>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Requested</Th>
              <Th>Agency</Th>
              <Th className="text-end">Amount</Th>
              <Th>Reference</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {[...openDisb, ...doneDisb].map((x) => (
              <tr key={x.id}>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(x.createdAt, tz)}</Td>
                <Td>{x.load.agency.name}</Td>
                <Td className="text-end tabular-nums">{formatMoney(x.amountMinor, x.currency)}</Td>
                <Td className="font-mono text-xs">{x.providerRef ?? "—"}</Td>
                <Td>
                  <CollectionStatusChip status={x.status} />
                </Td>
                <Td>
                  {(x.status === "CREATED" || x.status === "PROCESSING") && (
                    <ActionButton endpoint={`/api/lender/disbursements/${x.id}`} size="sm" variant="brand" success="Disbursed to Rihla" data-testid="disburse-now">
                      Disburse now
                    </ActionButton>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Loan book</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Loan</Th>
              <Th>Agency</Th>
              <Th className="text-end">Principal</Th>
              <Th className="text-end">Fee</Th>
              <Th>Due</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {recent.map((d) => (
              <tr key={d.id}>
                <Td className="font-mono text-xs">{d.lenderLoanRef}</Td>
                <Td>{d.creditLine.org.name}</Td>
                <Td className="text-end tabular-nums">{formatMoney(d.principalMinor, d.currency)}</Td>
                <Td className="text-end tabular-nums">{formatMoney(d.feeMinor, d.currency, { decimals: true })}</Td>
                <Td className="text-xs">{formatDate(d.dueDate, tz)}</Td>
                <Td>
                  <LoanStatusChip status={d.status} raw />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
