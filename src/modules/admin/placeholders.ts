// Generates clearly-fake placeholder documents (PDF and PNG) stamped "SAMPLE" for the demo seed.
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { PNG } from "pngjs";

export async function samplePdf(title: string, lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawRectangle({ x: 30, y: 30, width: 535, height: 782, borderColor: rgb(0.04, 0.12, 0.23), borderWidth: 2 });
  page.drawText("RIHLA DEMO ENVIRONMENT", { x: 50, y: 780, size: 10, font: bold, color: rgb(0.06, 0.64, 0.64) });
  page.drawText(title, { x: 50, y: 740, size: 22, font: bold, color: rgb(0.04, 0.12, 0.23) });
  lines.forEach((l, i) => page.drawText(l, { x: 50, y: 700 - i * 22, size: 12, font, color: rgb(0.2, 0.2, 0.25) }));
  page.drawText("SAMPLE", { x: 120, y: 260, size: 120, font: bold, color: rgb(0.85, 0.2, 0.2), opacity: 0.25, rotate: degrees(35) });
  page.drawText("This is a fake document generated for a product demo. It has no legal validity.", {
    x: 50,
    y: 60,
    size: 9,
    font,
    color: rgb(0.4, 0.4, 0.45),
  });
  return Buffer.from(await doc.save());
}

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

type RGB = [number, number, number];

function fillRect(png: PNG, x0: number, y0: number, w: number, h: number, c: RGB) {
  for (let y = Math.max(0, y0); y < Math.min(png.height, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(png.width, x0 + w); x++) {
      const i = (png.width * y + x) << 2;
      png.data[i] = c[0];
      png.data[i + 1] = c[1];
      png.data[i + 2] = c[2];
      png.data[i + 3] = 255;
    }
}

function drawText(png: PNG, text: string, x: number, y: number, scale: number, c: RGB) {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch] ?? FONT[" "];
    glyph.forEach((row, ry) => [...row].forEach((bit, rx) => bit === "1" && fillRect(png, cx + rx * scale, y + ry * scale, scale, scale, c)));
    cx += 6 * scale;
  }
}

function textWidth(text: string, scale: number) {
  return text.length * 6 * scale - scale;
}

/** A 640×420 PNG "photo" placeholder with a big SAMPLE stamp. */
export function samplePng(subtitle: string, bg: RGB = [214, 230, 236]): Buffer {
  const png = new PNG({ width: 640, height: 420 });
  fillRect(png, 0, 0, 640, 420, bg);
  for (let y = 0; y < 420; y += 28) fillRect(png, 0, y, 640, 2, [bg[0] - 18, bg[1] - 18, bg[2] - 18]);
  fillRect(png, 20, 20, 600, 6, [11, 31, 58]);
  fillRect(png, 20, 394, 600, 6, [11, 31, 58]);
  drawText(png, "SAMPLE", (640 - textWidth("SAMPLE", 14)) / 2, 110, 14, [200, 40, 40]);
  const sub = subtitle.slice(0, 30);
  drawText(png, sub, Math.max(24, (640 - textWidth(sub, 4)) / 2), 250, 4, [11, 31, 58]);
  drawText(png, "RIHLA DEMO - NOT A REAL DOCUMENT", (640 - textWidth("RIHLA DEMO - NOT A REAL DOCUMENT", 2)) / 2, 330, 2, [15, 120, 120]);
  return PNG.sync.write(png);
}
