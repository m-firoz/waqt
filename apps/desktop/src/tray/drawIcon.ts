import type { PillMode, ThemeManifest, TrayIconStyle } from "@waqt/core";

export interface TrayIconSpec {
  style: TrayIconStyle;
  mode: PillMode;
  /** Digits style: the text to show ("42", "2h"). */
  text: string;
  /** Ring style: fraction of the countdown remaining, 0…1. */
  remaining: number;
  /** Pixel size (16 at 100% display scaling, 24 at 150%, 32 at 200%). */
  size: number;
  /** Colours per mode and renderer ("smooth" or "pixel") come from the theme. */
  tray: ThemeManifest["tray"];
}

/** Tray icon size for the current display scaling. */
export function trayIconSize(devicePixelRatio = globalThis.devicePixelRatio || 1): number {
  return Math.min(64, Math.max(16, Math.round(16 * devicePixelRatio)));
}

/** Draws the tray icon and returns its raw RGBA pixels (size × size × 4 bytes). */
export function drawTrayIcon(spec: TrayIconSpec): Uint8Array {
  const { size } = spec;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas not available");
  const colours = spec.tray.colors[spec.mode];
  const pixel = spec.tray.renderer === "pixel";

  if (spec.style === "digits") {
    if (pixel) drawPixelDigits(ctx, size, spec.text || "-", colours);
    else drawSmoothDigits(ctx, size, spec.text || "•", colours);
  } else if (pixel) {
    drawPixelRing(ctx, size, spec.remaining, colours.fill);
  } else {
    drawSmoothRing(ctx, size, spec.remaining, colours.fill);
  }
  return new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer);
}

type Ctx = OffscreenCanvasRenderingContext2D;
type Colours = { fill: string; text: string };

function drawSmoothDigits(ctx: Ctx, size: number, text: string, c: Colours) {
  // Rounded square in the mode colour, with the number on top.
  ctx.fillStyle = c.fill;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, Math.max(2, Math.round(size / 5)));
  ctx.fill();
  ctx.fillStyle = c.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Largest bold font that fits with a 1px margin.
  let px = Math.round(size * 0.8);
  for (; px > 6; px--) {
    ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= size - 2) break;
  }
  ctx.fillText(text, size / 2, size / 2 + size * 0.04);
}

function drawSmoothRing(ctx: Ctx, size: number, remaining: number, fill: string) {
  // A faint full circle, with the remaining part drawn in the mode colour.
  const lw = Math.max(2, Math.round(size / 7));
  const radius = size / 2 - lw / 2 - 0.5;
  const c = size / 2;
  ctx.lineWidth = lw;
  ctx.strokeStyle = "rgba(128,128,128,0.45)";
  ctx.beginPath();
  ctx.arc(c, c, radius, 0, Math.PI * 2);
  ctx.stroke();
  const r = Math.min(1, Math.max(0, remaining));
  if (r > 0) {
    ctx.strokeStyle = fill;
    ctx.beginPath();
    const start = -Math.PI / 2; // 12 o'clock
    ctx.arc(c, c, radius, start, start + r * Math.PI * 2);
    ctx.stroke();
  }
  // A centre dot, so the state shows even when the ring is nearly empty.
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(c, c, Math.max(1.5, size / 8), 0, Math.PI * 2);
  ctx.fill();
}

/** A 3×5 pixel font: each glyph is 5 rows of 3 bits. */
const GLYPHS: Record<string, number[]> = {
  "0": [7, 5, 5, 5, 7],
  "1": [2, 6, 2, 2, 7],
  "2": [7, 1, 7, 4, 7],
  "3": [7, 1, 7, 1, 7],
  "4": [5, 5, 7, 1, 1],
  "5": [7, 4, 7, 1, 7],
  "6": [7, 4, 7, 5, 7],
  "7": [7, 1, 1, 2, 2],
  "8": [7, 5, 7, 5, 7],
  "9": [7, 5, 7, 1, 7],
  h: [4, 4, 7, 5, 5],
  "-": [0, 0, 7, 0, 0],
};

function drawPixelDigits(ctx: Ctx, size: number, text: string, c: Colours) {
  // Square block (no rounding), with blocky digits scaled by whole pixels.
  ctx.fillStyle = c.fill;
  ctx.fillRect(0, 0, size, size);
  const chars = [...text].filter((ch) => GLYPHS[ch]);
  const cols = chars.length * 4 - 1; // 3 wide + 1 gap
  const unit = Math.max(1, Math.floor(Math.min((size - 2) / cols, (size - 2) / 5)));
  const x0 = Math.floor((size - cols * unit) / 2);
  const y0 = Math.floor((size - 5 * unit) / 2);
  ctx.fillStyle = c.text;
  chars.forEach((ch, i) => {
    GLYPHS[ch].forEach((row, y) => {
      for (let x = 0; x < 3; x++) {
        if (row & (4 >> x)) ctx.fillRect(x0 + (i * 4 + x) * unit, y0 + y * unit, unit, unit);
      }
    });
  });
}

function drawPixelRing(ctx: Ctx, size: number, remaining: number, fill: string) {
  // 16 square "lights" round the edge, lit clockwise from 12 o'clock for the time remaining,
  // plus a square in the middle in the mode colour.
  const block = Math.max(2, Math.floor(size / 7));
  const steps = 16;
  const lit = Math.round(Math.min(1, Math.max(0, remaining)) * steps);
  const c = size / 2;
  const radius = size / 2 - block / 2 - 0.5;
  for (let i = 0; i < steps; i++) {
    const a = -Math.PI / 2 + (i / steps) * Math.PI * 2;
    const x = Math.round(c + Math.cos(a) * radius - block / 2);
    const y = Math.round(c + Math.sin(a) * radius - block / 2);
    ctx.fillStyle = i < lit ? fill : "rgba(128,128,128,0.45)";
    ctx.fillRect(x, y, block, block);
  }
  const mid = Math.max(2, Math.round(size / 4));
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(c - mid / 2), Math.round(c - mid / 2), mid, mid);
}
