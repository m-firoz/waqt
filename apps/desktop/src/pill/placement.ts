/**
 * Where the pill goes on screen. Pure geometry in physical pixels, so it can be tested
 * without a real display.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Gap between the pill and the screen edge / taskbar, in logical pixels. */
export const PILL_MARGIN = 16;

/** How much of the pill must be on a screen for a saved position to count as usable. */
const MIN_VISIBLE = { width: 40, height: 16 };

function overlap(a: Rect, b: Rect): { width: number; height: number } {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return { width: Math.max(0, width), height: Math.max(0, height) };
}

/** Bottom-right corner of a work area (above the taskbar), with a margin. */
export function defaultPillPosition(workArea: Rect, pill: { width: number; height: number }, scaleFactor: number): Point {
  const m = Math.round(PILL_MARGIN * scaleFactor);
  return {
    x: workArea.x + workArea.width - pill.width - m,
    y: workArea.y + workArea.height - pill.height - m,
  };
}

/**
 * Is enough of the pill on some screen to see and grab it? (A monitor may have been unplugged.)
 * `screens` are whole monitors, taskbars included — the pill may sit on top of a taskbar.
 */
export function isUsablePosition(pos: Point, pill: { width: number; height: number }, screens: Rect[]): boolean {
  const rect = { ...pos, ...pill };
  return screens.some((w) => {
    const o = overlap(rect, w);
    return o.width >= Math.min(MIN_VISIBLE.width, pill.width) && o.height >= Math.min(MIN_VISIBLE.height, pill.height);
  });
}

/**
 * Keep the pill fully on the screen it is mostly on (e.g. after it grew wider near the
 * right edge). Positions that are already inside are returned unchanged.
 */
export function clampOntoScreen(pos: Point, pill: { width: number; height: number }, screens: Rect[]): Point {
  if (screens.length === 0) return pos;
  const rect = { ...pos, ...pill };
  const best = screens
    .map((w) => ({ w, o: overlap(rect, w) }))
    .sort((a, b) => b.o.width * b.o.height - a.o.width * a.o.height)[0].w;
  const x = Math.min(Math.max(pos.x, best.x), best.x + best.width - pill.width);
  const y = Math.min(Math.max(pos.y, best.y), best.y + best.height - pill.height);
  return { x: Math.round(x), y: Math.round(y) };
}

/** Where to put the pill at startup: the saved spot if it's still on a screen, else the default corner. */
export function initialPillPosition(
  saved: Point | null,
  pill: { width: number; height: number },
  screens: Rect[],
  primary: { workArea: Rect; scaleFactor: number },
): Point {
  if (saved && isUsablePosition(saved, pill, screens)) return clampOntoScreen(saved, pill, screens);
  return defaultPillPosition(primary.workArea, pill, primary.scaleFactor);
}
