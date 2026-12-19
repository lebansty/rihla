import { requirePageActor } from "@/lib/auth/actor";
import { activeFleet } from "@/modules/tracking/service";
import { PageHeader } from "@/components/shell";
import { FleetBoard } from "./board";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live map" };

export default async function LiveMapPage() {
  await requirePageActor(["ADMIN"]);
  const trucks = await activeFleet();
  return (
    <div>
      <PageHeader title="Live map" subtitle="Every active truck, colour-coded by trip status. Updates every 5 seconds." />
      <FleetBoard initial={trucks} />
    </div>
  );
}
