"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, MapPin, Route as RouteIcon, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { LoadsMap } from "@/components/map";
import { EmptyState } from "@/components/states";
import { api } from "@/lib/client/api";
import { formatMoney } from "@/lib/money";
import { formatDateTime, shortPlace } from "@/lib/format";
import { formatDuration, formatKm, type LatLng } from "@/lib/geo/geo";
import { truckLabel } from "@/modules/fleet/truckTypes";
import { useT } from "@/lib/i18n/client";

interface LoadCard {
  id: string;
  pickupAddress: string;
  dropAddress: string;
  pickup: LatLng;
  drop: LatLng;
  pickupWindowStart: string;
  weightTonnes: number;
  goodsType: string;
  truckType: string;
  priceMinor: number;
  currency: string;
  distanceMeters: number;
  durationSeconds: number;
  agency: string;
  payLater: boolean;
}

export function LoadsBoard({ loads, canAccept, timezone, myTruck }: { loads: LoadCard[]; canAccept: boolean; timezone: string; myTruck: string | null }) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; msg: string } | null>(null);

  if (loads.length === 0) return <EmptyState title="No open loads right now" body="New loads appear here automatically. Keep 'Available for loads' switched on." />;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-navy-100" id="loads-map">
        <LoadsMap loads={loads.map((l) => ({ id: l.id, pickup: l.pickup, drop: l.drop, label: `${shortPlace(l.pickupAddress)} → ${shortPlace(l.dropAddress)}` }))} selected={selected} height={260} />
      </div>
      {loads.map((l) => (
        <Card key={l.id} className={selected === l.id ? "border-brand-500 ring-2 ring-brand-100" : ""} data-testid="load-card" data-load-id={l.id}>
          <div className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-lg font-bold leading-tight">
                  {shortPlace(l.pickupAddress)} → {shortPlace(l.dropAddress)}
                </p>
                <p className="text-xs text-slate-500">{l.agency}</p>
              </div>
              <div className="text-end">
                <p className="text-xl font-extrabold tabular-nums text-navy-900">{formatMoney(l.priceMinor, l.currency)}</p>
                {l.payLater && <p className="text-[11px] font-semibold text-emerald-700">100% paid after delivery</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <span className="flex items-center gap-1.5">
                <RouteIcon className="size-4 text-slate-400" /> {formatKm(l.distanceMeters)} · {formatDuration(l.durationSeconds)}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="size-4 text-slate-400" /> {formatDateTime(l.pickupWindowStart, timezone)}
              </span>
              <span className="flex items-center gap-1.5">
                <Weight className="size-4 text-slate-400" /> {l.weightTonnes} t · {l.goodsType}
              </span>
              <span className={l.truckType === myTruck ? "font-semibold text-emerald-700" : "text-slate-500"}>{truckLabel(l.truckType)}</span>
            </div>
            <p className="flex items-start gap-1 text-xs text-slate-500">
              <MapPin className="mt-0.5 size-3 shrink-0" /> {l.pickupAddress}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="lg"
                onClick={() => {
                  setSelected(l.id);
                  document.getElementById("loads-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              >
                {t("driver.viewOnMap")}
              </Button>
              <Button
                size="lg"
                variant="brand"
                disabled={!canAccept}
                loading={busy === l.id}
                data-testid="accept-load"
                onClick={async () => {
                  setBusy(l.id);
                  setError(null);
                  try {
                    const res = await api<{ redirect: string }>(`/api/loads/${l.id}/accept`, { method: "POST" });
                    router.push(res.redirect);
                  } catch (e) {
                    setError({ id: l.id, msg: (e as Error).message });
                    setBusy(null);
                    router.refresh();
                  }
                }}
              >
                {t("driver.accept")}
              </Button>
            </div>
            {error?.id === l.id && <p className="text-sm text-red-600">{error.msg}</p>}
          </div>
        </Card>
      ))}
    </div>
  );
}
