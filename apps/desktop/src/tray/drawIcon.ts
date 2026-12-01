import type { PillMode, TrayIconStyle } from "@waqt/core";

/**
 * Placeholder colours per pill mode. These move into theme tokens in Milestone 11
 * (each theme's manifest will supply its own tray palette and renderer style).
 */
export const TRAY_PALETTE: Record<PillMode, { fill: string; text: string }> = {
  neutral: { fill: "#37474f", text: "#ffffff" },
  open: { fill: "#1b7f4c", text: "#ffffff" },
  closing: { fill: "#e09b00", text: "#1a1a1a" },
  forbidden: { fill: "#b3261e", text: "#ffffff" },
  tahajjud: { fill: "#3f3d99", text: "#ffffff" },
};

export interface TrayIconSpec {
  style: TrayIconStyle;
  mode: PillMode;
  /** Digits style: the text to show ("42", "2h"). */
  text: string;
  /** Ring style: fraction of the countdown remaining, 0…1. */
  remaining: number;
  /** Pixel size (16 at 100% display scaling, 24 at 150%, 32 at 200%). */
  size: number;
}

/** Tray icon size for the current display scaling. */
export function trayIconSize(devicePixelRatio = globalThis.devicePixelRatio || 1): number {
  return Math.min(64, Math.max(16, Math.round(16 * devicePixelRatio)));
}

/** Draws the tray icon and returns its raw RGBA pixels (size × size × 4 bytes). */
export function drawTrayIcon(spec: TrayIconSpec): Uint8Array {
  const { size, mode } = spec;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas not available");
  const colours = TRAY_PALETTE[mode];

  if (spec.style === "digits") {
    // Rounded square in the mode colour, with the number on top.
    const r = Math.max(2, Math.round(size / 5));
    ctx.fillStyle = colours.fill;
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, r);
    ctx.fill();

    const text = spec.text || "•";
    ctx.fillStyle = colours.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Largest bold font that fits with a 1px margin.
    let px = Math.round(size * 0.8);
    for (; px > 6; px--) {
      ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
      if (ctx.measureText(text).width <= size - 2) break;
    }
    ctx.fillText(text, size / 2, size / 2 + size * 0.04);
  } else {
    // Progress ring: a faint full circle, with the remaining part drawn in the mode colour.
    const lw = Math.max(2, Math.round(size / 7));
    const radius = size / 2 - lw / 2 - 0.5;
    const c = size / 2;
    ctx.lineWidth = lw;
    ctx.strokeStyle = "rgba(128,128,128,0.45)";
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, Math.PI * 2);
    ctx.stroke();

    const remaining = Math.min(1, Math.max(0, spec.remaining));
    if (remaining > 0) {
      ctx.strokeStyle = colours.fill;
      ctx.lineCap = "butt";
      ctx.beginPath();
      const start = -Math.PI / 2; // 12 o'clock
      ctx.arc(c, c, radius, start, start + remaining * Math.PI * 2);
      ctx.stroke();
    }
    // A centre dot in the mode colour, so the state shows even when the ring is nearly empty.
    ctx.fillStyle = colours.fill;
    ctx.beginPath();
    ctx.arc(c, c, Math.max(1.5, size / 8), 0, Math.PI * 2);
    ctx.fill();
  }

  return new Uint8Array(ctx.getImageData(0, 0, size, size).data.buffer);
}
