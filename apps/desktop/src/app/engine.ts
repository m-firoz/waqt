import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ReminderClock,
  addDays,
  getPillState,
  getSchedulesAround,
  hijriAt,
  isHijriSupported,
  isRamadan,
  localDateOf,
  prayedSet,
  prayerKey,
  toSettingsDocument,
  type DaySchedule,
  type HijriNow,
  type PillState,
  type Prayer,
  type PrayerLocation,
  type ReminderEvent,
  type SessionStatus,
  type Settings,
  type Storage,
} from "@waqt/core";
import { loadAndRepairSettings, openStorage } from "../storage";
import { log } from "./log";
import { playSound, stopSound } from "./sounds";

/**
 * Used until a location has been saved. Location detection and the picker arrive in
 * Milestone 9; until then Waqt calculates for Dhaka.
 */
export const FALLBACK_LOCATION: PrayerLocation = {
  name: "Dhaka",
  lat: 23.8103,
  lng: 90.4125,
  tz: "Asia/Dhaka",
};

/** Everything the UI surfaces (tray, pill, panel) need at one moment. */
export interface Snapshot {
  now: Date;
  location: PrayerLocation;
  settings: Settings;
  schedules: DaySchedule[];
  pill: PillState;
  hijri: HijriNow | null;
  ramadan: boolean;
  prayed: ReadonlySet<string>;
  /** Whether the pill should be on screen now (enabled, and not temporarily hidden). */
  pillVisible: boolean;
  /** When a temporary hide ends (epoch ms), if the pill is temporarily hidden. */
  pillHiddenUntil: number | null;
}

type Listener = (s: Snapshot) => void;

/** How often to recompute if the Rust tick ever stops arriving. */
const FALLBACK_INTERVAL_MS = 30_000;
/** A sound started longer ago than this has surely finished (adhans run a few minutes). */
const SOUND_STOP_WINDOW_MS = 15 * 60_000;

/**
 * The app's single source of live state. Recomputes on every tick (sent from Rust every few
 * seconds, so it keeps time even while the window is hidden) and after every user action,
 * then tells its listeners. All the rules live in @waqt/core; this only gathers inputs.
 */
export class Engine {
  private listeners = new Set<Listener>();
  private prayed: Set<string> = new Set();
  private prayedLoadedFor = "";
  private last: Snapshot | null = null;
  private readonly hijriOk = isHijriSupported();
  /** Temporary "hide the pill" (not saved: a restart shows it again). Epoch ms; 0 = not hidden. */
  private pillHiddenUntil = 0;
  /** Decides which reminder sounds are due; knows whether the PC is locked/asleep. */
  private readonly reminders = new ReminderClock();
  /** The prayer whose sound was played last, and when (so ticking it can stop the sound). */
  private lastSound: { key: string; at: number } | null = null;

  private constructor(
    readonly storage: Storage,
    private settings: Settings,
    private location: PrayerLocation,
  ) {}

  static async start(): Promise<Engine> {
    const storage = await openStorage();
    const { settings } = await loadAndRepairSettings(storage);
    const location = (await storage.lastUsedLocation()) ?? FALLBACK_LOCATION;
    const engine = new Engine(storage, settings, location);
    // Lock/sleep state from Rust (src-tauri/src/session.rs): now, and whenever it changes.
    await listen<SessionStatus>("waqt://session", (e) => engine.setSession(e.payload));
    engine.reminders.setSession(await invoke<SessionStatus>("session_state"));
    await engine.refresh();
    await listen("waqt://tick", () => void engine.refresh());
    setInterval(() => void engine.refresh(), FALLBACK_INTERVAL_MS);
    return engine;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    if (this.last) listener(this.last);
    return () => this.listeners.delete(listener);
  }

  get snapshot(): Snapshot | null {
    return this.last;
  }

  /** Recompute everything for the current moment and notify listeners. */
  async refresh(): Promise<Snapshot> {
    const now = new Date();
    const today = localDateOf(now, this.location.tz);
    // Reload ticks when the day changes (cheap otherwise: actions update the set directly).
    if (this.prayedLoadedFor !== today) await this.reloadPrayed(today);

    const schedules = getSchedulesAround(now, this.location, this.settings.calc);
    const hijri = this.hijriOk ? hijriAt(now, schedules, this.settings.hijriOffsetDays) : null;
    const ramadan = hijri ? isRamadan(hijri.date, this.settings.ramadanMode) : this.settings.ramadanMode === "on";
    const pill = getPillState({ now, schedules, settings: this.settings.reminders, prayed: this.prayed, ramadan });

    const hiddenNow = now.getTime() < this.pillHiddenUntil;
    if (!hiddenNow) this.pillHiddenUntil = 0;
    const snap: Snapshot = {
      now,
      location: this.location,
      settings: this.settings,
      schedules,
      pill,
      hijri,
      ramadan,
      prayed: this.prayed,
      pillVisible: this.settings.display.pillEnabled && !hiddenNow,
      pillHiddenUntil: hiddenNow ? this.pillHiddenUntil : null,
    };
    this.last = snap;
    for (const l of this.listeners) l(snap);

    const due = this.reminders.check({ now, schedules, settings: this.settings.reminders, prayed: this.prayed });
    for (const event of due) void this.play(event);
    return snap;
  }

  private async play(event: ReminderEvent): Promise<void> {
    const played = await playSound(event.sound, this.settings.adhanFile);
    log("info", `reminder: ${event.prayer} ${event.kind}${event.third ? ` (third ${event.third})` : ""} → ${event.sound}${played ? "" : " (not played)"}`);
    if (played) this.lastSound = { key: prayerKey(event.prayerDate, event.prayer), at: Date.now() };
  }

  /** The PC was locked/unlocked or went to sleep/woke up. */
  private setSession(status: SessionStatus): void {
    log("info", `session: ${status.locked ? "locked" : "unlocked"}, ${status.asleep ? "asleep" : "awake"}`);
    this.reminders.setSession(status);
    void this.refresh();
  }

  private async reloadPrayed(today: string) {
    // Two days back covers last night's Isha (it belongs to yesterday) with room to spare.
    const events = await this.storage.listPrayerEvents({ from: addDays(today, -2), to: addDays(today, 1) });
    this.prayed = prayedSet(events);
    this.prayedLoadedFor = today;
  }

  /** Tick (or untick) a prayer, then refresh. */
  async setPrayed(prayer: Prayer, prayerDate: string, prayed: boolean): Promise<void> {
    // Ticking a prayer stops its sound (e.g. a long adhan) if it's still playing.
    const recent = this.lastSound && Date.now() - this.lastSound.at < SOUND_STOP_WINDOW_MS;
    if (prayed && recent && this.lastSound?.key === prayerKey(prayerDate, prayer)) {
      this.lastSound = null;
      await stopSound();
    }
    await this.storage.addPrayerEvent({ prayer, prayerDate, type: prayed ? "prayed" : "unmarked" });
    this.prayedLoadedFor = "";
    await this.refresh();
  }

  /** Tick the prayer that's open right now, if any. */
  async markCurrentPrayed(): Promise<void> {
    const pill = this.last?.pill;
    if (pill?.canTick && pill.prayer && pill.prayerDate) await this.setPrayed(pill.prayer, pill.prayerDate, true);
  }

  /** Hide the pill until the given time (epoch ms). */
  async hidePillUntil(until: number): Promise<void> {
    this.pillHiddenUntil = until;
    await this.refresh();
  }

  /** Bring the pill back now: ends a temporary hide and turns it on if it was turned off. */
  async showPill(): Promise<void> {
    this.pillHiddenUntil = 0;
    if (this.settings.display.pillEnabled) {
      await this.refresh();
    } else {
      await this.updateSettings((s) => ({ ...s, display: { ...s.display, pillEnabled: true } }));
    }
  }

  /** Turn the pill off (saved). It comes back with showPill(). */
  async turnOffPill(): Promise<void> {
    this.pillHiddenUntil = 0;
    await this.updateSettings((s) => ({ ...s, display: { ...s.display, pillEnabled: false } }));
  }

  /** Change settings, save them, and refresh. */
  async updateSettings(change: (s: Settings) => Settings): Promise<void> {
    this.settings = change(this.settings);
    await this.storage.saveSettingsDocument(toSettingsDocument(this.settings));
    await this.refresh();
  }
}

let started: Promise<Engine> | null = null;

/** The one Engine for this window (safe to call repeatedly, e.g. from React effects). */
export function getEngine(): Promise<Engine> {
  started ??= Engine.start();
  return started;
}
