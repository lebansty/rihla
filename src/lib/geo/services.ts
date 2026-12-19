import "server-only";
import { config } from "@/lib/config";
import { haversine, straightRoute, type LatLng } from "./geo";

export interface RouteResult {
  distanceMeters: number;
  durationSeconds: number;
  geometry: LatLng[];
  source: "osrm" | "fallback";
}

const routeCache = new Map<string, RouteResult>();

/** Driving route from OSRM. Falls back to a straight line × 1.3 so the demo never breaks offline. */
export async function getRoute(from: LatLng, to: LatLng): Promise<RouteResult> {
  const key = `${from.map((n) => n.toFixed(4)).join(",")}>${to.map((n) => n.toFixed(4)).join(",")}`;
  const hit = routeCache.get(key);
  if (hit) return hit;
  const base = config().OSRM_BASE_URL.replace(/\/$/, "");
  const url = `${base}/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=simplified&geometries=geojson`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": config().GEO_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = (await res.json()) as {
      code: string;
      routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
    };
    const r = data.routes?.[0];
    if (data.code !== "Ok" || !r) throw new Error(`OSRM code ${data.code}`);
    const result: RouteResult = {
      distanceMeters: Math.round(r.distance),
      durationSeconds: Math.round(r.duration),
      geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng),
      source: "osrm",
    };
    routeCache.set(key, result);
    return result;
  } catch (e) {
    console.warn("[geo] OSRM unavailable, using straight-line fallback:", (e as Error).message);
    const distanceMeters = Math.round(haversine(from, to) * 1.3);
    return {
      distanceMeters,
      durationSeconds: Math.round(distanceMeters / (45_000 / 3600)),
      geometry: straightRoute(from, to),
      source: "fallback",
    };
  }
}

export interface PlaceResult {
  label: string;
  lat: number;
  lng: number;
}

// Nominatim usage policy: max 1 request/second, identify the app with a User-Agent, cache results.
const searchCache = new Map<string, PlaceResult[]>();
const g = globalThis as unknown as { __nominatimNext?: number };

async function throttle(): Promise<void> {
  const now = Date.now();
  const next = Math.max(now, g.__nominatimNext ?? 0);
  g.__nominatimNext = next + 1100;
  if (next > now) await new Promise((r) => setTimeout(r, next - now));
}

export async function searchPlaces(q: string, countryCodes?: string): Promise<PlaceResult[]> {
  const query = q.trim().slice(0, 200);
  if (query.length < 3) return [];
  const key = `${countryCodes ?? ""}|${query.toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit) return hit;
  await throttle();
  const base = config().NOMINATIM_BASE_URL.replace(/\/$/, "");
  const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "6", addressdetails: "0" });
  if (countryCodes) params.set("countrycodes", countryCodes);
  try {
    const res = await fetch(`${base}/search?${params}`, {
      headers: { "User-Agent": config().GEO_USER_AGENT, "Accept-Language": "en" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    const data = (await res.json()) as { display_name: string; lat: string; lon: string }[];
    const results = data.map((d) => ({ label: d.display_name, lat: Number(d.lat), lng: Number(d.lon) }));
    searchCache.set(key, results);
    return results;
  } catch (e) {
    console.warn("[geo] Nominatim search failed:", (e as Error).message);
    return [];
  }
}

export async function reversePlace(lat: number, lng: number): Promise<string> {
  await throttle();
  const base = config().NOMINATIM_BASE_URL.replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/reverse?lat=${lat}&lon=${lng}&format=jsonv2&zoom=14`, {
      headers: { "User-Agent": config().GEO_USER_AGENT, "Accept-Language": "en" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const d = (await res.json()) as { display_name?: string };
    return d.display_name ?? `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch {
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}
