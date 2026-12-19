"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Satellite } from "lucide-react";
import { haversine } from "@/lib/geo/geo";
import { useT } from "@/lib/i18n/client";

interface QueuedPing {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  recordedAt: string;
}

const SEND_EVERY_MS = 15_000;
const MIN_MOVE_M = 100;

/**
 * Shares the phone's GPS while a trip is active: watchPosition (high accuracy), queue a ping every 15 s
 * or after 100 m, keep the queue in localStorage, and flush it in batches with retry when the network drops.
 */
export function LocationSharer({ tripId, active }: { tripId: string; active: boolean }) {
  const t = useT();
  const key = `rihla_pings_${tripId}`;
  const [state, setState] = useState<"idle" | "waiting" | "sharing" | "denied" | "unsupported" | "error">("idle");
  const [lastFix, setLastFix] = useState<{ at: number; accuracy: number | null } | null>(null);
  const [queued, setQueued] = useState(0);
  const [simulating, setSimulating] = useState(false);
  const lastQueued = useRef<{ at: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!active) return;
    if (!("geolocation" in navigator)) {
      setState("unsupported");
      return;
    }
    setState("waiting");
    const read = (): QueuedPing[] => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? "[]") as QueuedPing[];
      } catch {
        return [];
      }
    };
    const write = (q: QueuedPing[]) => {
      localStorage.setItem(key, JSON.stringify(q.slice(-500)));
      setQueued(q.length);
    };
    setQueued(read().length);

    const flush = async () => {
      const q = read();
      if (!q.length || !navigator.onLine) return;
      const batch = q.slice(0, 100);
      try {
        const res = await fetch(`/api/trips/${tripId}/pings`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pings: batch }) });
        if (res.ok) {
          const body = (await res.json()) as { simulating?: boolean };
          setSimulating(Boolean(body.simulating));
          write(read().slice(batch.length));
        } else if (res.status === 409 || res.status === 403) {
          write([]); // trip no longer active: drop the queue
        }
      } catch {
        /* offline — keep the queue and retry on the next tick */
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setState("sharing");
        const now = Date.now();
        const { latitude: lat, longitude: lng, accuracy, speed, heading } = pos.coords;
        setLastFix({ at: now, accuracy });
        const prev = lastQueued.current;
        const moved = prev ? haversine([prev.lat, prev.lng], [lat, lng]) : Infinity;
        if (!prev || now - prev.at >= SEND_EVERY_MS || moved >= MIN_MOVE_M) {
          lastQueued.current = { at: now, lat, lng };
          write([...read(), { lat, lng, accuracy: accuracy ?? null, speed: speed ?? null, heading: heading ?? null, recordedAt: new Date(pos.timestamp || now).toISOString() }]);
          if (moved >= MIN_MOVE_M && prev) void flush();
        }
      },
      (err) => setState(err.code === err.PERMISSION_DENIED ? "denied" : "error"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    const timer = setInterval(flush, SEND_EVERY_MS);
    window.addEventListener("online", flush);

    // Ask the browser to keep the screen on (where supported).
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (lock = l)).catch(() => undefined);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      window.removeEventListener("online", flush);
      void flush();
      void lock?.release();
    };
  }, [active, key, tripId]);

  if (!active) return null;

  if (state === "denied" || state === "unsupported" || state === "error")
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <p className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="size-5" /> {state === "denied" ? "Location permission is off" : state === "unsupported" ? "This browser can't share location" : "Can't get a GPS fix"}
        </p>
        {state === "denied" ? (
          <ul className="mt-2 list-disc space-y-1 ps-5">
            <li>Android Chrome: tap the lock icon next to the address → Permissions → Location → Allow.</li>
            <li>iPhone Safari: Settings → Privacy & Security → Location Services → Safari Websites → While Using.</li>
            <li>Then reload this page. The agency can&apos;t see your truck until location is on.</li>
          </ul>
        ) : (
          <p className="mt-1">Move to an open area and keep this screen open. We&apos;ll keep trying.</p>
        )}
      </div>
    );

  return (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" data-testid="sharing-indicator">
      <span className="relative mt-1 flex size-3">
        <span className="pulse-ring absolute inline-flex size-full rounded-full bg-emerald-500" />
        <span className="relative inline-flex size-3 rounded-full bg-emerald-600" />
      </span>
      <div className="flex-1">
        <p className="flex items-center gap-2 font-semibold">
          <Satellite className="size-4" /> {t("driver.sharingLocation")}
          {simulating && <span className="rounded bg-amber-200 px-1.5 text-xs text-amber-900">Simulation running</span>}
        </p>
        <p className="text-xs">
          {state === "waiting" ? "Waiting for GPS fix…" : lastFix ? `Last fix ${Math.round((Date.now() - lastFix.at) / 1000)}s ago · ±${Math.round(lastFix.accuracy ?? 0)} m` : null}
          {queued > 0 && ` · ${queued} waiting to upload`}
        </p>
        <p className="mt-1 text-xs opacity-80">{t("driver.keepOpen")}</p>
      </div>
    </div>
  );
}
