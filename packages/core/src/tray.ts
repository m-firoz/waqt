/**
 * What the tray shows: the text inside the icon, how full the progress ring is, and the tooltip.
 * Drawing the icon happens in the desktop app; deciding what to draw happens here.
 */
import type { HijriNow } from "./hijri";
import type { PillState } from "./pill";

/** Windows tray tooltips hold at most 127 characters. */
export const TRAY_TOOLTIP_MAX = 127;

/**
 * Text for the "digits" tray icon: minutes left while under 100 ("42"), otherwise whole hours
 * ("2h"). Empty when there's nothing to count down.
 */
export function trayIconText(msLeft: number | undefined): string {
  if (msLeft === undefined || !Number.isFinite(msLeft)) return "";
  const minutes = Math.max(0, Math.ceil(msLeft / 60_000));
  if (minutes < 100) return String(minutes);
  return `${Math.floor(minutes / 60)}h`;
}

/** Fraction of the current countdown still remaining, 1 → 0 (for the "ring" tray icon). */
export function ringRemaining(pill: PillState, now: Date): number {
  if (!pill.countdownTo || !pill.countdownFrom) return 0;
  const total = pill.countdownTo.getTime() - pill.countdownFrom.getTime();
  if (total <= 0) return 0;
  const left = pill.countdownTo.getTime() - now.getTime();
  return Math.min(1, Math.max(0, left / total));
}

/**
 * Tooltip lines: what's happening now, the Hijri date (plus the moon-sighting hint on the 29th),
 * and the location. Trimmed to Windows' limit, dropping the least important lines first.
 */
export function trayTooltip(pill: PillState, hijri: HijriNow | null, locationName: string): string {
  const lines = ["Waqt", pill.label, hijri?.date.label, hijri?.moonSightingHint ? "Moon sighting tonight — check the date tomorrow" : undefined, locationName]
    .filter((l): l is string => Boolean(l));
  // Drop (in order) the hint, the app name, then the location until it fits.
  const dropOrder = ["Moon sighting tonight — check the date tomorrow", "Waqt", locationName];
  let text = lines.join("\n");
  for (const drop of dropOrder) {
    if (text.length <= TRAY_TOOLTIP_MAX) break;
    const i = lines.indexOf(drop);
    if (i >= 0) lines.splice(i, 1);
    text = lines.join("\n");
  }
  return text.length <= TRAY_TOOLTIP_MAX ? text : `${text.slice(0, TRAY_TOOLTIP_MAX - 1)}…`;
}
