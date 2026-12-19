/** Pure geometry helpers. Coordinates are [lat, lng]. */
export type LatLng = [number, number];

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(path: LatLng[]): number {
  let d = 0;
  for (let i = 1; i < path.length; i++) d += haversine(path[i - 1], path[i]);
  return d;
}

/** Index of the path vertex nearest to `p`. */
export function nearestIndex(path: LatLng[], p: LatLng): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = haversine(path[i], p);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Remaining distance along the planned route from the vertex nearest to `p` to the end. */
export function remainingAlongRoute(path: LatLng[], p: LatLng): number {
  if (path.length < 2) return 0;
  const i = nearestIndex(path, p);
  return haversine(p, path[i]) + pathLength(path.slice(i));
}

/** Resample a path into `n` evenly spaced points by distance. */
export function resample(path: LatLng[], n: number): LatLng[] {
  if (path.length === 0 || n <= 0) return [];
  if (path.length === 1 || n === 1) return [path[0]];
  const total = pathLength(path);
  const step = total / (n - 1);
  const out: LatLng[] = [path[0]];
  let seg = 1;
  let segStartDist = 0;
  let segLen = haversine(path[0], path[1]);
  for (let k = 1; k < n - 1; k++) {
    const target = k * step;
    while (seg < path.length - 1 && segStartDist + segLen < target) {
      segStartDist += segLen;
      seg++;
      segLen = haversine(path[seg - 1], path[seg]);
    }
    const t = segLen === 0 ? 0 : Math.min(1, (target - segStartDist) / segLen);
    const a = path[seg - 1];
    const b = path[seg];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  out.push(path[path.length - 1]);
  return out;
}

export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Straight-line fallback route (used when OSRM is unreachable), densified for smooth replay. */
export function straightRoute(from: LatLng, to: LatLng, points = 30): LatLng[] {
  return resample([from, to], points);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${m.toString().padStart(2, "0")} min`;
}

export function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

export function isLatLngArray(v: unknown): v is LatLng[] {
  return Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number");
}
