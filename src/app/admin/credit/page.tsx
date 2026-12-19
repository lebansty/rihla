import { requirePageActor } from "@/lib/auth/actor";
import { agenciesWithCredit } from "@/modules/admin/service";
import { getCreditSummary } from "@/modules/credit/service";
import { PageHeader } from "@/components/shell";
import { Card, Table, Td, Th } from "@/components/ui/primitives";
import { VerificationChip } from "@/components/status";
import { formatMoney, fromMinor, COUNTRY_CURRENCY, type Currency } from "@/lib/money";
import { CreditLineForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Credit limits" };

export default async function CreditPage() {
  await requirePageActor(["ADMIN"]);
  const orgs = await agenciesWithCredit();
  const summaries = await Promise.all(orgs.map((o) => getCreditSummary(o.id)));
  return (
    <div>
      <PageHeader title="Pay Later credit limits" subtitle="Limits are set by Rihla on the finance partner's behalf (demo)." />
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>Agency</Th>
              <Th>Status</Th>
              <Th className="text-end">Used</Th>
              <Th className="text-end">Available</Th>
              <Th>Limit & tenors</Th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o, i) => {
              const s = summaries[i];
              const ccy = (o.creditLine?.currency ?? COUNTRY_CURRENCY[o.countryCode] ?? "INR") as Currency;
              return (
                <tr key={o.id}>
                  <Td>
                    <p className="font-semibold">{o.name}</p>
                    <p className="text-xs text-slate-500">
                      {o.countryCode} · {ccy}
                    </p>
                  </Td>
                  <Td>
                    <VerificationChip status={o.verificationStatus} />
                  </Td>
                  <Td className="text-end tabular-nums">{s ? formatMoney(s.usedMinor, ccy) : "—"}</Td>
                  <Td className="text-end tabular-nums">{s ? formatMoney(s.availableMinor, ccy) : "—"}</Td>
                  <Td>
                    <CreditLineForm orgId={o.id} currency={ccy} limit={o.creditLine ? fromMinor(o.creditLine.limitMinor, ccy) : 0} tenors={o.creditLine?.allowedTenors ?? [30, 45, 60]} disabled={o.verificationStatus !== "VERIFIED"} />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
