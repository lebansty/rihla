/** Display helpers. Data is stored in UTC and shown in the viewer's time zone. */

export function formatDateTime(d: Date | string | null | undefined, timeZone = "Asia/Kolkata", locale = "en-IN"): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat(locale, { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}

export function formatDate(d: Date | string | null | undefined, timeZone = "Asia/Kolkata", locale = "en-IN"): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat(locale, { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(d));
}

export function formatTime(d: Date | string | null | undefined, timeZone = "Asia/Kolkata", locale = "en-IN"): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(d));
}

export function timeAgo(d: Date | string | null | undefined, now = Date.now()): string {
  if (!d) return "—";
  const s = Math.round((now - new Date(d).getTime()) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function daysUntil(d: Date | string, now = Date.now()): number {
  return Math.ceil((new Date(d).getTime() - now) / 86_400_000);
}

export function shortPlace(address: string): string {
  const parts = address.split(",").map((p) => p.trim());
  // Seed / hand-typed addresses look like "Site, City, State"; geocoder results start with the place name.
  return parts.length === 3 ? parts[1] : parts[0];
}

export function shortId(id: string): string {
  return id.slice(-6).toUpperCase();
}

/** Optional cargo size and piece count, e.g. "4 × 2.2 × 1.8 m · 24 pieces". Null when none were given. */
export function formatCargo(l: { lengthM?: number | null; widthM?: number | null; heightM?: number | null; pieces?: number | null }): string | null {
  const dims = [l.lengthM, l.widthM, l.heightM];
  const parts: string[] = [];
  if (dims.some((d) => d != null)) {
    const fmt = (d: number | null | undefined) => (d == null ? "?" : String(Math.round(d * 100) / 100));
    parts.push(`${dims.map(fmt).join(" × ")} m (L × W × H)`);
  }
  if (l.pieces != null) parts.push(`${l.pieces} piece${l.pieces === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : null;
}
