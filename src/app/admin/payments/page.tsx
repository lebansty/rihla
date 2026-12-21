import Link from "next/link";
import { requirePageActor } from "@/lib/auth/actor";
import { paymentsOverview } from "@/modules/admin/service";
import { listCollections } from "@/modules/payments/collections";
import { PageHeader } from "@/components/shell";
import { Card, CardHeader, CardTitle, Table, Td, Th } from "@/components/ui/primitives";
import { COLLECTION_SOURCE_LABEL, CollectionStatusChip, LoanStatusChip, PayoutStatusChip, SimulatedBadge } from "@/components/status";
import { AutoRefresh } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, shortId } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payments" };

export default async function PaymentsPage() {
  const actor = await requirePageActor(["ADMIN"]);
  const [{ payouts, drawdowns, repayments, ledger }, collections] = await Promise.all([paymentsOverview(), listCollections({ take: 100 })]);
  const tz = actor.timezone;
  return (
    <div className="space-y-6">
      <AutoRefresh ms={6000} />
      <PageHeader title="Payments" subtitle="Money received by Rihla, driver payouts, loans, repayments and the double-entry ledger." actions={<SimulatedBadge />} />

      <Card data-testid="collections-table">
        <CardHeader>
          <CardTitle>Money received by Rihla</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Created</Th>
              <Th>Load</Th>
              <Th>Source</Th>
              <Th>Agency</Th>
              <Th className="text-end">Amount</Th>
              <Th className="text-end">Refunded</Th>
              <Th>Reference</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {collections.map((c) => (
              <tr key={c.id}>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(c.createdAt, tz)}</Td>
                <Td>{c.tripId ? <Link href={`/admin/trips/${c.tripId}`} className="font-mono text-brand-700">#{shortId(c.tripId)}</Link> : <span className="font-mono text-xs">{shortId(c.loadId)}</span>}</Td>
                <Td>
                  {COLLECTION_SOURCE_LABEL[c.source]}
                  {c.purpose === "AWARD" && <span className="text-xs text-slate-500"> · higher bid</span>}
                </Td>
                <Td>{c.load.agency.name}</Td>
                <Td className="text-end tabular-nums">{formatMoney(c.amountMinor, c.currency)}</Td>
                <Td className="text-end tabular-nums">{c.refundedMinor ? formatMoney(c.refundedMinor, c.currency) : "—"}</Td>
                <Td className="font-mono text-xs">{c.providerRef ?? "—"}</Td>
                <Td>
                  <CollectionStatusChip status={c.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Driver payouts by Rihla (100% after delivery)</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Created</Th>
              <Th>Trip</Th>
              <Th>Stage</Th>
              <Th>Driver</Th>
              <Th className="text-end">Amount</Th>
              <Th>Idempotency key</Th>
              <Th>Bank ref</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {payouts.map((p) => (
              <tr key={p.id}>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(p.createdAt, tz)}</Td>
                <Td>
                  <Link href={`/admin/trips/${p.tripId}`} className="font-mono text-brand-700">
                    #{shortId(p.tripId)}
                  </Link>
                </Td>
                <Td>{p.stage}</Td>
                <Td>{p.driver.name}</Td>
                <Td className="text-end tabular-nums">{formatMoney(p.amountMinor, p.currency)}</Td>
                <Td className="font-mono text-xs">{p.idempotencyKey.replace(/^trip:\w+(?=\w{6}:)/, "trip:…")}</Td>
                <Td className="font-mono text-xs">{p.lenderTxnRef ?? "—"}</Td>
                <Td>
                  <PayoutStatusChip status={p.status} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Loans (drawdowns)</CardTitle>
          </CardHeader>
          <Table>
            <thead>
              <tr>
                <Th>Ref</Th>
                <Th>Agency</Th>
                <Th className="text-end">Principal</Th>
                <Th className="text-end">Fee</Th>
                <Th>Due</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {drawdowns.map((d) => (
                <tr key={d.id}>
                  <Td className="font-mono text-xs">{d.lenderLoanRef ?? "…"}</Td>
                  <Td>{d.creditLine.org.name}</Td>
                  <Td className="text-end tabular-nums">{formatMoney(d.principalMinor, d.currency)}</Td>
                  <Td className="text-end tabular-nums">{formatMoney(d.feeMinor, d.currency)}</Td>
                  <Td className="whitespace-nowrap text-xs">{formatDate(d.dueDate, tz)}</Td>
                  <Td>
                    <LoanStatusChip status={d.status} raw />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Repayments</CardTitle>
          </CardHeader>
          <Table>
            <thead>
              <tr>
                <Th>Paid</Th>
                <Th>Reference</Th>
                <Th>Agency</Th>
                <Th className="text-end">Amount</Th>
                <Th>On time</Th>
              </tr>
            </thead>
            <tbody>
              {repayments.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(r.paidAt, tz)}</Td>
                  <Td className="font-mono text-xs">{r.reference}</Td>
                  <Td>{r.drawdown.creditLine.org.name}</Td>
                  <Td className="text-end tabular-nums">{formatMoney(r.amountMinor, r.currency, { decimals: true })}</Td>
                  <Td>{r.drawdown.dueDate && r.paidAt <= r.drawdown.dueDate ? <span className="text-emerald-700">Yes</span> : <span className="text-red-600">Late</span>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ledger (append-only, double-entry)</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Time</Th>
              <Th>Txn</Th>
              <Th>Account</Th>
              <Th className="text-end">Debit</Th>
              <Th className="text-end">Credit</Th>
              <Th>Memo</Th>
            </tr>
          </thead>
          <tbody>
            {ledger.map((l) => (
              <tr key={l.id}>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(l.createdAt, tz)}</Td>
                <Td className="font-mono text-[10px] text-slate-500">{l.txnId.slice(0, 8)}</Td>
                <Td className="font-mono text-xs">{l.account.replace(/:(\w{6})\w+$/, ":…$1")}</Td>
                <Td className="text-end tabular-nums">{l.debitMinor ? formatMoney(l.debitMinor, l.currency, { decimals: true }) : ""}</Td>
                <Td className="text-end tabular-nums">{l.creditMinor ? formatMoney(l.creditMinor, l.currency, { decimals: true }) : ""}</Td>
                <Td className="text-xs text-slate-500">{l.memo}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
