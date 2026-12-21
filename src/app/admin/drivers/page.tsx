import { Building2, User } from "lucide-react";
import { requirePageActor } from "@/lib/auth/actor";
import { driversByCompany } from "@/modules/fleet/service";
import { vehicleLabel } from "@/modules/fleet/vehicleTypes";
import { PageHeader } from "@/components/shell";
import { Card, CardHeader, CardTitle, Table, Td, Th } from "@/components/ui/primitives";
import { VerificationChip } from "@/components/status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Drivers" };

type DriverRow = Awaited<ReturnType<typeof driversByCompany>>["ownerDrivers"][number];

function DriverTable({ drivers }: { drivers: DriverRow[] }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Name</Th>
          <Th>Phone</Th>
          <Th>RC</Th>
          <Th>Licence</Th>
          <Th>Truck</Th>
          <Th>Available</Th>
          <Th>Status</Th>
        </tr>
      </thead>
      <tbody>
        {drivers.map((d) => (
          <tr key={d.id}>
            <Td className="font-semibold">{d.name}</Td>
            <Td>{d.user.phone}</Td>
            <Td className="font-mono text-xs">{d.vehicleNumber}</Td>
            <Td className="font-mono text-xs">{d.licenceNumber}</Td>
            <Td>
              {vehicleLabel(d.vehicleType)}
              {d.capacityTonnes ? ` · ${d.capacityTonnes} t` : ""}
            </Td>
            <Td>{d.available ? "Yes" : "No"}</Td>
            <Td>
              <VerificationChip status={d.verificationStatus} />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export default async function DriversPage() {
  await requirePageActor(["ADMIN"]);
  const { companies, ownerDrivers } = await driversByCompany();
  return (
    <div className="space-y-6">
      <PageHeader title="Drivers by company" subtitle={`${companies.length} transport companies · ${ownerDrivers.length} owner-drivers`} />
      {companies.map((c) => (
        <Card key={c.name}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-brand-600" /> {c.name} <span className="text-sm font-normal text-slate-500">· {c.drivers.length} drivers</span>
            </CardTitle>
          </CardHeader>
          <DriverTable drivers={c.drivers} />
        </Card>
      ))}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="size-4 text-brand-600" /> Owner-drivers <span className="text-sm font-normal text-slate-500">· {ownerDrivers.length}</span>
          </CardTitle>
        </CardHeader>
        <DriverTable drivers={ownerDrivers} />
      </Card>
    </div>
  );
}
