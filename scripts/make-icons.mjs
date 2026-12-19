// Generates PNG app icons (navy tile, teal route + truck) for the PWA manifest.
import { PNG } from "pngjs";
import { writeFileSync } from "fs";

function icon(size, pad) {
  const png = new PNG({ width: size, height: size });
  const s = (size - pad * 2) / 48;
  const set = (x, y, [r, g, b]) => { if (x < 0 || y < 0 || x >= size || y >= size) return; const i = (size * y + x) << 2; png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255; };
  const NAVY = [11, 31, 58], TEAL = [15, 163, 163], WHITE = [255, 255, 255];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, NAVY);
  const P = (v) => pad + v * s;
  const circle = (cx, cy, r, c) => { for (let y = Math.floor(P(cy) - r * s); y <= P(cy) + r * s; y++) for (let x = Math.floor(P(cx) - r * s); x <= P(cx) + r * s; x++) if ((x - P(cx)) ** 2 + (y - P(cy)) ** 2 <= (r * s) ** 2) set(x, y, c); };
  const rect = (x0, y0, w, h, c) => { for (let y = Math.floor(P(y0)); y < P(y0 + h); y++) for (let x = Math.floor(P(x0)); x < P(x0 + w); x++) set(x, y, c); };
  // dotted route
  for (let t = 0; t <= 1; t += 0.06) { const x = 7 + 32 * t, y = 36 - 23 * t * t; circle(x, y, 1.1, TEAL); }
  circle(39, 12, 3.6, TEAL); circle(39, 12, 1.4, NAVY);
  rect(8, 22, 14, 9, WHITE); rect(22, 24.5, 5, 6.5, WHITE);
  circle(12, 32.4, 2.2, TEAL); circle(25.5, 32.4, 2.2, TEAL);
  return PNG.sync.write(png);
}
writeFileSync("public/icons/icon-192.png", icon(192, 0));
writeFileSync("public/icons/icon-512.png", icon(512, 0));
writeFileSync("public/icons/icon-512-maskable.png", icon(512, 64));
console.log("icons written");
