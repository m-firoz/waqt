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
  normalizeSettings,
  prayedSet,
  prayerKey,
  resolveDetectedLocation,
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
  type LocationSource,
} from "@waqt/core";
import { loadAndRepairSettings, openStorage } from "../storage";
import { getCities } from "./cities";
import { log } from "./log";
import { playSound, stopSound } from "./sounds";

/**
 * Only used for background maths (e.g. the Hijri date) before any location is known; the pill
 * and tray then ask the user to choose a location, and no reminders sound.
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
  /** No location saved yet (first run): `location` is only a placeholder. */
  locationMissing: boolean;
  /** Ask the user to pick a location: none saved and auto-locate couldn't find one (or is off). */
  locationPrompt: boolean;
  /** Goes up whenever a tick is added or undone (so views showing other days can reload). */
  prayedVersion: number;
}

type Listener = (s: Snapshot) => void;

/** How often to recompute if the Rust tick ever stops arriving. */
const FALLBACK_INTERVAL_MS = 30_000;
/** A sound started longer ago than this has surely finished (adhans run a few minutes). */
const SOUND_STOP_WINDOW_MS = 15 * 60_000;
/** How long "Location updated to ..." replaces the pill text. */
const NOTICE_MS = 15_000;
/** After a network change, wait this long (things settle), and don't look more often than this. */
const NETWORK_SETTLE_MS = 15_000;
const MIN_LOCATE_INTERVAL_MS = 2 * 60_000;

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
  /** A short message shown in place of the pill text until `until` (epoch ms). */
  private notice: { text: string; until: number } | null = null;
  private locating: Promise<void> | null = null;
  private lastLocateAt = 0;
  private networkTimer: ReturnType<typeof setTimeout> | null = null;
  private locationPrompt = false;
  private prayedVersion = 0;

  private constructor(
    readonly storage: Storage,
    private settings: Settings,
    /** null until a location is known (first run). */
    private location: PrayerLocation | null,
  ) {}

  static async start(): Promise<Engine> {
    const storage = await openStorage();
    const { settings } = await loadAndRepairSettings(storage);
    const location = await storage.lastUsedLocation();
    const engine = new Engine(storage, settings, location);
    // Lock/sleep state from Rust (src-tauri/src/session.rs): now, and whenever it changes.
    await listen<SessionStatus>("waqt://session", (e) => engine.setSession(e.payload));
    engine.reminders.setSession(await invoke<SessionStatus>("session_state"));
    await engine.refresh();
    await listen("waqt://tick", () => void engine.refresh());
    setInterval(() => void engine.refresh(), FALLBACK_INTERVAL_MS);
    // Look up the location now, and again after a network change (e.g. a new Wi-Fi).
    void engine.autoLocate("startup");
    await listen("waqt://network", () => engine.onNetworkChange());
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
    const location = this.location ?? FALLBACK_LOCATION;
    const today = localDateOf(now, location.tz);
    // Reload ticks when the day changes (cheap otherwise: actions update the set directly).
    if (this.prayedLoadedFor !== today) await this.reloadPrayed(today);

    const schedules = getSchedulesAround(now, location, this.settings.calc);
    const hijri = this.hijriOk ? hijriAt(now, schedules, this.settings.hijriOffsetDays) : null;
    const ramadan = hijri ? isRamadan(hijri.date, this.settings.ramadanMode) : this.settings.ramadanMode === "on";
    let pill = getPillState({ now, schedules, settings: this.settings.reminders, prayed: this.prayed, ramadan });
    if (!this.location) {
      pill = { mode: "neutral", label: this.locationPrompt ? "Choose your location" : "Finding your location…", canTick: false };
    } else if (this.notice && now.getTime() < this.notice.until) {
      pill = { ...pill, label: this.notice.text };
    } else {
      this.notice = null;
    }

    const hiddenNow = now.getTime() < this.pillHiddenUntil;
    if (!hiddenNow) this.pillHiddenUntil = 0;
    const snap: Snapshot = {
      now,
      location,
      settings: this.settings,
      schedules,
      pill,
      hijri,
      ramadan,
      prayed: this.prayed,
      pillVisible: this.settings.display.pillEnabled && !hiddenNow,
      pillHiddenUntil: hiddenNow ? this.pillHiddenUntil : null,
      locationMissing: !this.location,
      locationPrompt: !this.location && this.locationPrompt,
      prayedVersion: this.prayedVersion,
    };
    this.last = snap;
    for (const l of this.listeners) l(snap);

    // Without a real location the times would be wrong: stay silent.
    const due = !this.location ? [] : this.reminders.check({ now, schedules, settings: this.settings.reminders, prayed: this.prayed });
    for (const event of due) void this.play(event);
    return snap;
  }

  private async play(event: ReminderEvent): Promise<void> {
    const played = await playSound(event.sound, this.settings.adhanFile, this.settings.display.theme);
    log("info", `reminder: ${event.prayer} ${event.kind}${event.third ? ` (third ${event.third})` : ""} → ${event.sound}${played ? "" : " (not played)"}`);
    if (played) this.lastSound = { key: prayerKey(event.prayerDate, event.prayer), at: Date.now() };
  }

  /** The PC was locked/unlocked or went to sleep/woke up. */
  private setSession(status: SessionStatus): void {
    log("info", `session: ${status.locked ? "locked" : "unlocked"}, ${status.asleep ? "asleep" : "awake"}`);
    const woke = this.reminders.quiet && !status.asleep && !status.locked;
    this.reminders.setSession(status);
    void this.refresh();
    if (woke) void this.autoLocate("wake");
  }

  private onNetworkChange(): void {
    if (this.networkTimer) clearTimeout(this.networkTimer);
    this.networkTimer = setTimeout(() => {
      this.networkTimer = null;
      if (Date.now() - this.lastLocateAt >= MIN_LOCATE_INTERVAL_MS) void this.autoLocate("network change");
    }, NETWORK_SETTLE_MS);
  }

  /**
   * Ask Windows where the PC is and switch to the nearest city if it changed. If location is
   * off or fails, keep the saved location silently; with none saved, ask the user to pick one.
   */
  autoLocate(reason: string): Promise<void> {
    this.locating ??= this.runAutoLocate(reason).finally(() => (this.locating = null));
    return this.locating;
  }

  private async runAutoLocate(reason: string): Promise<void> {
    if (!this.settings.location.autoLocate) {
      if (!this.location) this.askForLocation("auto-locate is off");
      return;
    }
    this.lastLocateAt = Date.now();
    try {
      const pos = await invoke<{ lat: number; lng: number; accuracy: number }>("locate");
      const outcome = resolveDetectedLocation(pos, await getCities(), this.location);
      const what = outcome ? outcome.kind + (outcome.kind !== "same" ? ` ${outcome.location.name}` : "") : "no city";
      log("info", `location (${reason}): ${pos.lat.toFixed(3)}, ${pos.lng.toFixed(3)} ±${Math.round(pos.accuracy)} m → ${what}`);
      if (!outcome || outcome.kind === "same") return;
      if (!this.settings.location.autoLocate) return; // turned off while we were looking
      await this.applyLocation(outcome.location, "auto");
      if (outcome.kind === "changed") this.notice = { text: `Location updated to ${outcome.location.name}`, until: Date.now() + NOTICE_MS };
      await this.refresh();
    } catch (e) {
      log("info", `location (${reason}) unavailable: ${String(e)}${this.location ? `; keeping ${this.location.name}` : ""}`);
      if (!this.location) this.askForLocation("location unavailable");
    }
  }

  private askForLocation(why: string) {
    if (this.locationPrompt) return;
    log("info", `no location saved and ${why}: asking the user`);
    this.locationPrompt = true;
    void invoke("show_panel");
    void this.refresh();
  }

  private async applyLocation(location: PrayerLocation, source: LocationSource) {
    const { name, lat, lng, tz } = location;
    await this.storage.useLocation({ name, lat, lng, tz, source });
    this.location = { name, lat, lng, tz };
    this.locationPrompt = false;
    this.prayedLoadedFor = ""; // the local date may differ in the new time zone
  }

  /** The user picked a place. This turns auto-locate off, so the pick sticks. */
  async chooseLocation(location: PrayerLocation, source: Exclude<LocationSource, "auto">): Promise<void> {
    await this.applyLocation(location, source);
    this.notice = null;
    if (this.settings.location.autoLocate) {
      await this.updateSettings((s) => ({ ...s, location: { ...s.location, autoLocate: false } }));
    } else {
      await this.refresh();
    }
  }

  /** Turn auto-locate on (and look now) or off. */
  async setAutoLocate(on: boolean): Promise<void> {
    await this.updateSettings((s) => ({ ...s, location: { ...s.location, autoLocate: on } }));
    if (on) await this.autoLocate("turned on");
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
    this.prayedVersion++;
    this.prayedLoadedFor = "";
    await this.refresh();
  }

  /** Ticked prayers (prayerKey set) for prayer dates in [from, to] — for the log view. */
  async prayedBetween(from: string, to: string): Promise<Set<string>> {
    return prayedSet(await this.storage.listPrayerEvents({ from, to }));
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
    // Normalise so a bad value from any screen can never be saved (it's clamped or reset).
    const { settings, issues } = normalizeSettings(change(this.settings));
    if (issues.length) log("warn", `settings corrected: ${issues.join("; ")}`);
    this.settings = settings;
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
