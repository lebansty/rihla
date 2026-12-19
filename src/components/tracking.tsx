"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Navigation, Radio, Route as RouteIcon } from "lucide-react";
import { LiveMap } from "@/components/map";
import { formatDuration, formatKm, type LatLng } from "@/lib/geo/geo";
import { formatTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Snapshot {
  status: string;
  pings: { lat: number; lng: number; recordedAt: string; heading: number | null }[];
  last: { lat: number; lng: number; recordedAt: string; heading: number | null } | null;
  remainingMeters: number;
  etaSeconds: number | null;
  simulating: boolean;
}

/** Live trip feed: Server-Sent Events, falling back to polling every 5 s if SSE fails. */
export function useTripTracking(tripId: string, initialStatus: string) {
  const router = useRouter();
  const [trail, setTrail] = useState<LatLng[]>([]);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [mode, setMode] = useState<"connecting" | "sse" | "polling">("connecting");
  const statusRef = useRef(initialStatus);
  const sinceRef = useRef<string | null>(null);

  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    const apply = (s: Snapshot) => {
      if (cancelled) return;
      if (s.pings.length) {
        sinceRef.current = s.pings[s.pings.length - 1].recordedAt;
        setTrail((t) => [...t, ...s.pings.map((p) => [p.lat, p.lng] as LatLng)]);
      }
      setSnap(s);
      if (s.status !== statusRef.current) {
        statusRef.current = s.status;
        router.refresh();
      }
    };

    const startPolling = () => {
      if (poll) return;
      setMode("polling");
      const tick = async () => {
        try {
          const qs = sinceRef.current ? `?since=${encodeURIComponent(sinceRef.current)}` : "";
          const res = await fetch(`/api/trips/${tripId}/track${qs}`);
          if (res.ok) apply((await res.json()) as Snapshot);
        } catch {
          /* offline: try again next tick */
        }
      };
      void tick();
      poll = setInterval(tick, 5000);
    };

    if (typeof EventSource !== "undefined") {
      es = new EventSource(`/api/trips/${tripId}/stream`);
      let opened = false;
      es.addEventListener("snapshot", (e) => {
        opened = true;
        setMode("sse");
        apply(JSON.parse((e as MessageEvent).data) as Snapshot);
      });
      es.onerror = () => {
        // If the stream never delivered, or keeps failing, switch to polling.
        if (!opened || es?.readyState === EventSource.CLOSED) {
          es?.close();
          startPolling();
        }
      };
    } else {
      startPolling();
    }
    return () => {
      cancelled = true;
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, [tripId, router]);

  return { trail, snap, mode };
}

export function LiveTracking({ tripId, status, route, pickup, drop, timezone, height = 440 }: { tripId: string; status: string; route: LatLng[]; pickup: LatLng; drop: LatLng; timezone: string; height?: number }) {
  const { trail, snap, mode } = useTripTracking(tripId, status);
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, []);
  const last = snap?.last ?? null;
  return (
    <div className="overflow-hidden rounded-xl border border-navy-100 bg-white">
      <div className="relative">
        <LiveMap route={route} pickup={pickup} drop={drop} trail={trail} truck={last} height={height} follow={snap?.simulating} />
        <div className="pointer-events-none absolute end-3 top-3 z-[500] flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold shadow">
          <span className={cn("size-2 rounded-full", mode === "sse" ? "bg-emerald-500" : mode === "polling" ? "bg-amber-500" : "bg-slate-300")} />
          {mode === "sse" ? "Live" : mode === "polling" ? "Live (polling)" : "Connecting…"}
          {snap?.simulating && <span className="ms-1 rounded bg-amber-100 px-1.5 text-amber-800">Simulated GPS</span>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px bg-navy-100 sm:grid-cols-4">
        <Metric icon={<Clock />} label="ETA" value={snap?.etaSeconds != null ? formatDuration(snap.etaSeconds) : "—"} />
        <Metric icon={<RouteIcon />} label="Remaining" value={snap ? formatKm(snap.remainingMeters) : "—"} />
        <Metric icon={<Radio />} label="Last update" value={last ? timeAgo(last.recordedAt) : "No GPS yet"} sub={last ? formatTime(last.recordedAt, timezone) : undefined} />
        <Metric icon={<Navigation />} label="Position" value={last ? `${last.lat.toFixed(4)}, ${last.lng.toFixed(4)}` : "—"} />
      </div>
    </div>
  );
}

function Metric({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500 [&_svg]:size-3.5">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 font-semibold tabular-nums" data-testid={`track-${label.toLowerCase().replace(/\s/g, "-")}`}>
        {value}
      </p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  );
}
