"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FleetMap } from "@/components/map";
import { Card } from "@/components/ui/primitives";
import { TRIP_STATUS_STYLE, TripStatusChip } from "@/components/status";
import { EmptyState } from "@/components/states";
import { timeAgo } from "@/lib/format";

interface Truck {
  tripId: string;
  loadId: string;
  status: string;
  driver: string;
  rc: string;
  agency: string;
  from: string;
  to: string;
  lat: number;
  lng: number;
  lastSeen: string | null;
}

export function FleetBoard({ initial }: { initial: Truck[] }) {
  const [trucks, setTrucks] = useState(initial);
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await fetch("/api/admin/fleet");
        if (res.ok) setTrucks(((await res.json()) as { trucks: Truck[] }).trucks);
      } catch {
        /* keep last known */
      }
    }, 5000);
    return () => clearInterval(id);
  }, []);
  const statuses = ["ACCEPTED", "AT_PICKUP", "IN_TRANSIT", "AT_DROP"];
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="overflow-hidden rounded-xl border border-navy-100">
        <FleetMap
          height={560}
          trucks={trucks.map((t) => ({
            tripId: t.tripId,
            status: t.status,
            color: TRIP_STATUS_STYLE[t.status]?.hex ?? "#64748b",
            label: `${t.driver} · ${t.rc}`,
            sub: `${t.from} → ${t.to} · ${TRIP_STATUS_STYLE[t.status]?.label}`,
            lat: t.lat,
            lng: t.lng,
            href: `/admin/trips/${t.tripId}`,
          }))}
        />
      </div>
      <div className="space-y-3">
        <Card className="flex flex-wrap gap-3 p-3 text-xs">
          {statuses.map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <span className="size-3 rounded-full" style={{ background: TRIP_STATUS_STYLE[s].hex }} /> {TRIP_STATUS_STYLE[s].label}
            </span>
          ))}
        </Card>
        {trucks.length === 0 && <EmptyState title="No active trucks" />}
        {trucks.map((t) => (
          <Link key={t.tripId} href={`/admin/trips/${t.tripId}`} className="block" data-testid="fleet-truck">
            <Card className="p-3 hover:border-brand-400">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{t.driver}</p>
                <TripStatusChip status={t.status} />
              </div>
              <p className="text-sm text-slate-600">
                {t.from} → {t.to}
              </p>
              <p className="text-xs text-slate-400">
                {t.agency} · {t.lastSeen ? `GPS ${timeAgo(t.lastSeen)}` : "no GPS yet"}
              </p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
