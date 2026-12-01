import { invoke } from "@tauri-apps/api/core";
import { Image } from "@tauri-apps/api/image";
import { Menu, MenuItem, PredefinedMenuItem } from "@tauri-apps/api/menu";
import { TrayIcon } from "@tauri-apps/api/tray";
import { adjustHijriOffset, formatClock, prayerName, ringRemaining, trayIconText, trayTooltip } from "@waqt/core";
import type { Engine, Snapshot } from "../app/engine";
import { log } from "../app/log";
import { openPanel } from "../panel/nav";
import { getTheme } from "../theme/themes";
import { drawTrayIcon, trayIconSize } from "./drawIcon";

/** The tray is created in Rust (id "main"); this keeps its icon, tooltip and menu up to date. */
export async function startTray(engine: Engine): Promise<void> {
  const tray = await TrayIcon.getById("main");
  if (!tray) {
    log("error", "Tray icon 'main' not found");
    return;
  }

  const markItem = await MenuItem.new({ id: "mark", text: "Mark prayed", enabled: false, action: () => void engine.markCurrentPrayed() });
  // Shows the pill's real state: visible → turn it off; hidden for a while or off → show it now.
  const pillItem = await MenuItem.new({
    id: "pill",
    text: "Hide pill",
    action: () => void (engine.snapshot?.pillVisible ? engine.turnOffPill() : engine.showPill()),
  });
  const hijriInfo = await MenuItem.new({ id: "hijri-info", text: "Hijri date", enabled: false });
  const hijriPlus = await MenuItem.new({ id: "hijri-plus", text: "Hijri date +1 day", action: () => void engine.updateSettings((s) => adjustHijriOffset(s, 1)) });
  const hijriMinus = await MenuItem.new({ id: "hijri-minus", text: "Hijri date −1 day", action: () => void engine.updateSettings((s) => adjustHijriOffset(s, -1)) });
  const settingsItem = await MenuItem.new({ id: "settings", text: "Settings…", action: () => openPanel("settings") });
  const quitItem = await MenuItem.new({ id: "quit", text: "Quit Waqt", action: () => void invoke("quit_app") });
  const separator = () => PredefinedMenuItem.new({ item: "Separator" });

  const menu = await Menu.new({
    items: [markItem, await separator(), pillItem, await separator(), hijriInfo, hijriPlus, hijriMinus, await separator(), settingsItem, quitItem],
  });
  await tray.setMenu(menu);

  // Only touch the tray when something visible changed (the tick arrives every few seconds).
  let iconKey = "";
  let tooltip = "";
  let menuKey = "";

  engine.subscribe((snap: Snapshot) => {
    void (async () => {
      const { pill, settings, now } = snap;
      const size = trayIconSize();
      const msLeft = pill.countdownTo ? pill.countdownTo.getTime() - now.getTime() : undefined;
      const text = trayIconText(msLeft);
      // The ring redraws in 1/64 steps, so at most a few times a minute.
      const ringStep = Math.round(ringRemaining(pill, now) * 64);
      const style = settings.display.trayIconStyle;
      const theme = getTheme(settings.display.theme);
      const key = `${theme.id}|${style}|${pill.mode}|${size}|${style === "digits" ? text : ringStep}`;
      if (key !== iconKey) {
        iconKey = key;
        const rgba = drawTrayIcon({ style, mode: pill.mode, text, remaining: ringStep / 64, size, tray: theme.tray });
        const image = await Image.new(rgba, size, size);
        await tray.setIcon(image);
        await image.close();
      }

      const tip = trayTooltip(pill, snap.hijri, snap.location.name);
      if (tip !== tooltip) {
        tooltip = tip;
        await tray.setTooltip(tip);
      }

      const current = pill.canTick && pill.prayer ? snap.schedules.find((s) => s.date === pill.prayerDate) : undefined;
      const markText = current && pill.prayer ? `✓ Mark ${prayerName(pill.prayer, current, settings.reminders)} prayed` : "Mark prayed";
      const offset = settings.hijriOffsetDays;
      const hijriText = snap.hijri
        ? `${snap.hijri.date.label}${offset ? ` (${offset > 0 ? "+" : "−"}${Math.abs(offset)} day${Math.abs(offset) > 1 ? "s" : ""})` : ""}`
        : "Hijri date unavailable";
      const pillText = snap.pillVisible
        ? "Hide pill"
        : snap.pillHiddenUntil !== null
          ? `Show pill now (hidden until ${formatClock(new Date(snap.pillHiddenUntil), snap.location.tz, settings.display.timeFormat)})`
          : "Show pill";
      const mk = `${markText}|${pill.canTick}|${pillText}|${hijriText}|${offset}`;
      if (mk !== menuKey) {
        menuKey = mk;
        await markItem.setText(markText);
        await markItem.setEnabled(Boolean(current));
        await pillItem.setText(pillText);
        await hijriInfo.setText(hijriText);
        await hijriPlus.setEnabled(offset < 2);
        await hijriMinus.setEnabled(offset > -2);
      }
    })().catch((e) => log("error", `Tray update failed: ${e instanceof Error ? e.message : String(e)}`));
  });
}
