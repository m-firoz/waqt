import { emit, listen } from "@tauri-apps/api/event";
import { LogicalSize, PhysicalPosition } from "@tauri-apps/api/dpi";
import { Window, availableMonitors, primaryMonitor, type Monitor } from "@tauri-apps/api/window";
import { PRAYERS, prayerName } from "@waqt/core";
import type { Engine, Snapshot } from "../app/engine";
import { log } from "../app/log";
import { clampOntoScreen, initialPillPosition, type Point, type Rect } from "./placement";
import { cssFor, getTheme } from "../theme/themes";
import { PILL_EVENTS, type PillAction, type PillSize, type PillView } from "./protocol";

const SAVE_POSITION_DELAY_MS = 700;
const HOUR_MS = 3600_000;

const screenBounds = (m: Monitor): Rect => ({
  x: m.position.x,
  y: m.position.y,
  width: m.size.width,
  height: m.size.height,
});

const workArea = (m: Monitor): Rect => ({
  x: m.workArea.position.x,
  y: m.workArea.position.y,
  width: m.workArea.size.width,
  height: m.workArea.size.height,
});

/**
 * Runs in the main window. Decides whether the pill is visible, what it says, how big it is
 * and where it sits; saves its position when the user drags it.
 */
export async function startPill(engine: Engine): Promise<void> {
  const win = await Window.getByLabel("pill");
  if (!win) {
    log("error", "Pill window not found");
    return;
  }

  let visible = false;
  let lastViewKey = "";
  let lastView: PillView | null = null;
  let placed = false;
  let size: PillSize = { width: 180, height: 34 };
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSaved: Point | null = engine.snapshot?.settings.display.pillPosition ?? null;

  // Whole screens, taskbars included: the user may park the pill on a taskbar.
  // (Only the default position avoids the taskbar.)
  const monitors = async () => (await availableMonitors()).map(screenBounds);

  async function physicalSize(): Promise<{ width: number; height: number }> {
    const sf = await win!.scaleFactor();
    return { width: Math.round(size.width * sf), height: Math.round(size.height * sf) };
  }

  /** First placement: saved spot if still on a screen, else bottom-right of the main screen. */
  async function place() {
    const primary = await primaryMonitor();
    const areas = await monitors();
    if (!primary || areas.length === 0) return;
    const saved = engine.snapshot?.settings.display.pillPosition ?? null;
    const pos = initialPillPosition(saved, await physicalSize(), areas, { workArea: workArea(primary), scaleFactor: primary.scaleFactor });
    await win!.setPosition(new PhysicalPosition(pos.x, pos.y));
    placed = true;
  }

  /** Resize to fit the content, keeping the pill on screen if it grew. */
  async function applySize() {
    await win!.setSize(new LogicalSize(size.width, size.height));
    if (!placed) return;
    const pos = await win!.outerPosition();
    const clamped = clampOntoScreen({ x: pos.x, y: pos.y }, await physicalSize(), await monitors());
    if (clamped.x !== pos.x || clamped.y !== pos.y) await win!.setPosition(new PhysicalPosition(clamped.x, clamped.y));
  }

  let cssKey = "";
  let css = "";
  function viewFor(snap: Snapshot): PillView {
    const { pill, schedules, settings } = snap;
    const sched = schedules.find((s) => s.date === pill.prayerDate);
    const tickName = pill.canTick && pill.prayer && sched ? prayerName(pill.prayer, sched, settings.reminders) : undefined;
    const { theme, themeMode } = settings.display;
    const themeKey = `${theme}|${themeMode}`;
    if (themeKey !== cssKey) {
      cssKey = themeKey;
      css = cssFor(getTheme(theme), themeMode);
    }
    return { label: pill.label, mode: pill.mode, canTick: pill.canTick, ...(tickName ? { tickName } : {}), themeCss: css, pillStyle: settings.display.pillStyle };
  }

  async function update(snap: Snapshot) {
    const view = viewFor(snap);
    lastView = view;
    const key = JSON.stringify(view);
    if (key !== lastViewKey) {
      lastViewKey = key;
      await emit(PILL_EVENTS.state, view);
    }

    const shouldShow = snap.pillVisible;
    if (shouldShow && !visible) {
      if (!placed) await place();
      await win!.show();
      visible = true;
    } else if (!shouldShow && visible) {
      await win!.hide();
      visible = false;
    }
  }

  async function onAction(action: PillAction) {
    log("info", `pill action: ${action}`);
    const snap = engine.snapshot;
    if (!snap) return;
    switch (action) {
      case "tick":
        await engine.markCurrentPrayed();
        return;
      case "hide-hour":
        await engine.hidePillUntil(Date.now() + HOUR_MS);
        return;
      case "hide-next-prayer": {
        const t = snap.now.getTime();
        const next = snap.schedules
          .flatMap((s) => PRAYERS.map((p) => s.windows[p].start.getTime()))
          .filter((start) => start > t)
          .sort((a, b) => a - b)[0];
        await engine.hidePillUntil(next ?? t + HOUR_MS);
        return;
      }
      case "turn-off":
        // Comes back with "Show pill" in the tray menu (or settings).
        await engine.turnOffPill();
        return;
    }
  }

  await listen<PillAction>(PILL_EVENTS.action, (e) => void onAction(e.payload).catch((err) => log("error", `Pill action failed: ${err}`)));
  await listen(PILL_EVENTS.ready, () => {
    lastViewKey = "";
    if (lastView) void emit(PILL_EVENTS.state, lastView);
  });
  await listen<PillSize>(PILL_EVENTS.size, (e) => {
    const next = { width: Math.max(80, Math.min(600, e.payload.width)), height: Math.max(24, Math.min(80, e.payload.height)) };
    if (next.width === size.width && next.height === size.height) return;
    size = next;
    void applySize().catch((err) => log("error", `Pill resize failed: ${err}`));
  });

  // Remember where the user drags it (debounced; programmatic moves to the same spot are ignored).
  await win.onMoved(({ payload }) => {
    if (!placed) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const pos = { x: payload.x, y: payload.y };
      if (lastSaved && lastSaved.x === pos.x && lastSaved.y === pos.y) return;
      lastSaved = pos;
      void engine.updateSettings((s) => ({ ...s, display: { ...s.display, pillPosition: pos } }));
    }, SAVE_POSITION_DELAY_MS);
  });

  engine.subscribe((snap) => void update(snap).catch((err) => log("error", `Pill update failed: ${err}`)));
}
