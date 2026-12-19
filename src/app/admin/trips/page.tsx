import Link from "next/link";
import { requirePageActor } from "@/lib/auth/actor";
import { listTripsAdmin } from "@/modules/trips/service";
import { agenciesWithCredit } from "@/modules/admin/service";
import { driversByCompany } from "@/modules/fleet/service";
import { PageHeader } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, Input, Select, Table, Td, Th } from "@/components/ui/primitives";
import { LoanStatusChip, TRIP_STATUS_STYLE, TripStatusChip } from "@/components/status";
import { EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortId, shortPlace } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trips" };

export default async function AdminTrips({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePageActor(["ADMIN"]);
  const f = await searchParams;
  const [trips, agencies, drivers] = await Promise.all([listTripsAdmin({ q: f.q, status: f.status, agencyId: f.agency, driverId: f.driver, from: f.from, to: f.to }), agenciesWithCredit(), driversByCompany()]);
  const allDrivers = [...drivers.companies.flatMap((c) => c.drivers), ...drivers.ownerDrivers];
  return (
    <div className="space-y-4">
      <PageHeader title="Trips" subtitle={`${trips.length} results`} />
      <Card className="p-4">
        <form className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7" method="get">
          <Input name="q" placeholder="Search place, goods, agency…" defaultValue={f.q} className="lg:col-span-2" />
          <Select name="status" defaultValue={f.status ?? ""}>
            <option value="">All statuses</option>
            {Object.entries(TRIP_STATUS_STYLE).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Select name="agency" defaultValue={f.agency ?? ""}>
            <option value="">All agencies</option>
            {agencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Select name="driver" defaultValue={f.driver ?? ""}>
            <option value="">All drivers</option>
            {allDrivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Input type="date" name="from" defaultValue={f.from} aria-label="From date" />
          <div className="flex gap-2">
            <Input type="date" name="to" defaultValue={f.to} aria-label="To date" />
            <Button type="submit">Filter</Button>
          </div>
        </form>
      </Card>
      {trips.length === 0 ? (
        <EmptyState title="No trips match these filters" />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Trip</Th>
                <Th>Route</Th>
                <Th>Agency</Th>
                <Th>Driver</Th>
                <Th className="text-end">Price</Th>
                <Th>Loan</Th>
                <Th>Status</Th>
                <Th>Created</Th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id} className="hover:bg-navy-50/50">
                  <Td>
                    <Link href={`/admin/trips/${t.id}`} className="font-mono font-semibold text-brand-700">
                      #{shortId(t.id)}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {shortPlace(t.load.pickupAddress)} → {shortPlace(t.load.dropAddress)}
                  </Td>
                  <Td>{t.load.agency.name}</Td>
                  <Td>{t.driver?.name ?? "—"}</Td>
                  <Td className="text-end tabular-nums">{formatMoney(t.load.priceMinor, t.load.currency)}</Td>
                  <Td>{t.drawdown ? <LoanStatusChip status={t.drawdown.status} raw /> : <span className="text-xs text-slate-400">{t.load.paymentMethod === "DIRECT" ? "Direct" : "—"}</span>}</Td>
                  <Td>
                    <TripStatusChip status={t.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-xs text-slate-500">{formatDateTime(t.createdAt, actor.timezone)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
