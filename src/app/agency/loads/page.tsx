import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { listTripsForAgency } from "@/modules/trips/service";
import { PageHeader } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card, Table, Td, Th } from "@/components/ui/primitives";
import { TripStatusChip } from "@/components/status";
import { EmptyState } from "@/components/states";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortPlace } from "@/lib/format";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";

export const dynamic = "force-dynamic";

export default async function AgencyLoads() {
  const actor = await requirePageActor(["AGENCY"]);
  const trips = await listTripsForAgency(actor.orgId!);
  return (
    <div>
      <PageHeader
        title="Loads"
        subtitle={`${trips.length} loads`}
        actions={
          actor.verificationStatus === "VERIFIED" && (
            <Button asChild variant="brand">
              <Link href="/agency/post">
                <Plus /> Post a load
              </Link>
            </Button>
          )
        }
      />
      {trips.length === 0 ? (
        <EmptyState title="No loads yet" body="Your posted loads and trips will appear here." />
      ) : (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Route</Th>
                <Th>Pickup</Th>
                <Th>Truck</Th>
                <Th>Driver</Th>
                <Th className="text-end">Price</Th>
                <Th>Payment</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id} className="hover:bg-navy-50/50">
                  <Td>
                    <Link href={`/agency/loads/${t.loadId}`} className="font-semibold text-navy-900 hover:text-brand-700">
                      {shortPlace(t.load.pickupAddress)} → {shortPlace(t.load.dropAddress)}
                    </Link>
                    <p className="text-xs text-slate-500">{t.load.goodsType}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(t.load.pickupWindowStart, actor.timezone)}</Td>
                  <Td className="whitespace-nowrap">{vehicleLabel(t.load.vehicleType)}</Td>
                  <Td>{t.driver?.name ?? <span className="text-slate-400">—</span>}</Td>
                  <Td className="text-end tabular-nums">{formatMoney(t.load.priceMinor, t.load.currency)}</Td>
                  <Td className="whitespace-nowrap">{t.load.paymentMethod === "PAY_LATER" ? `Pay Later ${t.load.tenorDays}d` : "Direct"}</Td>
                  <Td>
                    <TripStatusChip status={t.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
