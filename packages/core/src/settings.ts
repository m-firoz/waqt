/**
 * The complete settings document: schema, defaults, validation and version migrations.
 *
 * Stored as `{ schemaVersion, data }` (Section 10 of the spec). Loading is forgiving: anything
 * missing or invalid falls back to its default and is reported in `issues`, so a damaged or
 * hand-edited settings row can never stop the app from starting.
 */
import {
  CALCULATION_METHODS,
  DEFAULT_CALC_SETTINGS,
  type CalcSettings,
  type HighLatitudeRuleId,
  type Madhab,
} from "./calcSettings";
import { PRAYERS, type Prayer } from "./prayers";
import { DEFAULT_REMINDER_SETTINGS, type ReminderSettings, type StartTone } from "./reminders";

export type RamadanMode = "auto" | "on" | "off";
export type TimeFormat = "24h" | "12h";
export type ThemeMode = "system" | "light" | "dark";
export type TrayIconStyle = "digits" | "ring";

/** "theme": the pill uses the theme's colours for each state; "custom": the user's own colours. */
export type PillColors = "theme" | "custom";
export type PillFont = "theme" | "segoe" | "georgia" | "consolas";
export type PillTextSize = "small" | "medium" | "large";

/** How the floating pill looks (on top of the theme). */
export interface PillStyle {
  colors: PillColors;
  /** Custom colours (#rrggbb), used when colors = "custom". The state still shows as a small dot. */
  background: string;
  text: string;
  font: PillFont;
  size: PillTextSize;
  bold: boolean;
  /** A soft blob that slowly drifts around inside the pill (off by default). */
  blob: boolean;
  blobColor: string;
}

export interface Settings {
  calc: CalcSettings;
  reminders: ReminderSettings;
  /** A user-supplied adhan audio file (path), used when the start tone is "adhan". */
  adhanFile: string | null;
  /** Days added to the calculated Hijri date (−2 … +2) for local moon sighting. */
  hijriOffsetDays: number;
  /** "auto" follows the Hijri month (Ramadan = 9); "on"/"off" override it. */
  ramadanMode: RamadanMode;
  location: { autoLocate: boolean };
  display: {
    timeFormat: TimeFormat;
    themeMode: ThemeMode;
    /** Theme package id (folder name under assets/themes). */
    theme: string;
    trayIconStyle: TrayIconStyle;
    pillEnabled: boolean;
    /** Where the pill was last left, in physical screen pixels; null = default corner. */
    pillPosition: { x: number; y: number } | null;
    pillStyle: PillStyle;
  };
  system: { autostart: boolean };
}

export const CURRENT_SETTINGS_VERSION = 1;

export interface SettingsDocument {
  schemaVersion: number;
  data: Settings;
}

export const LIMITS = {
  adjustmentMinutes: { min: -60, max: 60 },
  forbiddenMinutes: { min: 0, max: 60 },
  endWarningMinutes: { min: 1, max: 120 },
  preReminderMinutes: { min: 1, max: 120 },
  jamaatOffsetMinutes: { min: 0, max: 180 },
  jumuahReminderMinutes: { min: 1, max: 180 },
  hijriOffsetDays: { min: -2, max: 2 },
} as const;

export const DEFAULT_SETTINGS: Settings = {
  calc: DEFAULT_CALC_SETTINGS,
  reminders: DEFAULT_REMINDER_SETTINGS,
  adhanFile: null,
  hijriOffsetDays: 0,
  ramadanMode: "auto",
  location: { autoLocate: true },
  display: {
    timeFormat: "24h",
    themeMode: "system",
    theme: "calm",
    trayIconStyle: "digits",
    pillEnabled: true,
    pillPosition: null,
    pillStyle: {
      colors: "theme",
      background: "#2e2a52",
      text: "#f6f1ff",
      font: "theme",
      size: "medium",
      bold: true,
      blob: false,
      blobColor: "#f0b45a",
    },
  },
  system: { autostart: true },
};

// ---------------------------------------------------------------------------
// Validation

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

class Reader {
  readonly issues: string[] = [];

  obj(v: unknown, path: string): Obj {
    if (v === undefined) return {};
    if (isObj(v)) return v;
    this.issues.push(`${path}: expected an object; using defaults`);
    return {};
  }

  int(v: unknown, def: number, lim: { min: number; max: number }, path: string): number {
    if (v === undefined) return def;
    if (typeof v !== "number" || !Number.isInteger(v)) {
      this.issues.push(`${path}: expected a whole number; using ${def}`);
      return def;
    }
    if (v < lim.min || v > lim.max) {
      const clamped = Math.min(lim.max, Math.max(lim.min, v));
      this.issues.push(`${path}: ${v} is outside ${lim.min}…${lim.max}; using ${clamped}`);
      return clamped;
    }
    return v;
  }

  bool(v: unknown, def: boolean, path: string): boolean {
    if (v === undefined) return def;
    if (typeof v === "boolean") return v;
    this.issues.push(`${path}: expected true/false; using ${def}`);
    return def;
  }

  oneOf<T extends string>(v: unknown, allowed: readonly T[], def: T, path: string): T {
    if (v === undefined) return def;
    if (typeof v === "string" && (allowed as readonly string[]).includes(v)) return v as T;
    this.issues.push(`${path}: ${JSON.stringify(v)} is not one of ${allowed.join(", ")}; using ${def}`);
    return def;
  }

  str(v: unknown, def: string, pattern: RegExp, path: string): string {
    if (v === undefined) return def;
    if (typeof v === "string" && pattern.test(v)) return v;
    this.issues.push(`${path}: invalid value; using ${def}`);
    return def;
  }

  point(v: unknown, path: string): { x: number; y: number } | null {
    if (v === undefined || v === null) return null;
    const ok = (n: unknown) => typeof n === "number" && Number.isInteger(n) && Math.abs(n) <= 100_000;
    if (isObj(v) && ok(v.x) && ok(v.y)) return { x: v.x as number, y: v.y as number };
    this.issues.push(`${path}: expected {x, y} in whole pixels; using the default position`);
    return null;
  }

  nullableStr(v: unknown, path: string): string | null {
    if (v === undefined || v === null) return null;
    if (typeof v === "string" && v.trim() !== "") return v;
    this.issues.push(`${path}: expected a file path or null; using null`);
    return null;
  }
}

const METHOD_IDS = CALCULATION_METHODS.map((m) => m.id);
const MADHABS: readonly Madhab[] = ["hanafi", "shafi"];
const HIGH_LAT: readonly HighLatitudeRuleId[] = ["recommended", "middleofthenight", "seventhofthenight", "twilightangle"];
const START_TONES: readonly StartTone[] = ["adhan", "notification", "silent"];
const ADJUSTMENT_KEYS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;

/**
 * Turns anything (parsed JSON from storage, a settings form) into valid Settings.
 * Unknown keys are dropped; invalid values fall back to defaults; out-of-range numbers are clamped.
 */
export function normalizeSettings(input: unknown): { settings: Settings; issues: string[] } {
  const r = new Reader();
  const d = DEFAULT_SETTINGS;
  if (input !== undefined && !isObj(input)) r.issues.push("settings: expected an object; using defaults");
  const root: Obj = isObj(input) ? input : {};

  const calcIn = r.obj(root.calc, "calc");
  const adjIn = r.obj(calcIn.adjustments, "calc.adjustments");
  const adjustments = { ...d.calc.adjustments };
  for (const k of ADJUSTMENT_KEYS) {
    adjustments[k] = r.int(adjIn[k], d.calc.adjustments[k], LIMITS.adjustmentMinutes, `calc.adjustments.${k}`);
  }
  const forbIn = r.obj(calcIn.forbiddenMinutes, "calc.forbiddenMinutes");
  const calc: CalcSettings = {
    method: r.oneOf(calcIn.method, METHOD_IDS, d.calc.method, "calc.method"),
    madhab: r.oneOf(calcIn.madhab, MADHABS, d.calc.madhab, "calc.madhab"),
    highLatitudeRule: r.oneOf(calcIn.highLatitudeRule, HIGH_LAT, d.calc.highLatitudeRule, "calc.highLatitudeRule"),
    adjustments,
    forbiddenMinutes: {
      sunrise: r.int(forbIn.sunrise, d.calc.forbiddenMinutes.sunrise, LIMITS.forbiddenMinutes, "calc.forbiddenMinutes.sunrise"),
      zawal: r.int(forbIn.zawal, d.calc.forbiddenMinutes.zawal, LIMITS.forbiddenMinutes, "calc.forbiddenMinutes.zawal"),
      sunset: r.int(forbIn.sunset, d.calc.forbiddenMinutes.sunset, LIMITS.forbiddenMinutes, "calc.forbiddenMinutes.sunset"),
    },
  };

  const remIn = r.obj(root.reminders, "reminders");
  const mosqueIn = r.obj(remIn.mosqueMode, "reminders.mosqueMode");
  const jamaatIn = r.obj(mosqueIn.jamaatOffsets, "reminders.mosqueMode.jamaatOffsets");
  const jumIn = r.obj(remIn.jumuah, "reminders.jumuah");
  const dr = d.reminders;
  const reminders: ReminderSettings = {
    startTone: r.oneOf(remIn.startTone, START_TONES, dr.startTone, "reminders.startTone"),
    endWarningMinutes: r.int(remIn.endWarningMinutes, dr.endWarningMinutes, LIMITS.endWarningMinutes, "reminders.endWarningMinutes"),
    mosqueMode: {
      enabled: r.bool(mosqueIn.enabled, dr.mosqueMode.enabled, "reminders.mosqueMode.enabled"),
      preReminderMinutes: r.int(mosqueIn.preReminderMinutes, dr.mosqueMode.preReminderMinutes, LIMITS.preReminderMinutes, "reminders.mosqueMode.preReminderMinutes"),
      jamaatOffsets: Object.fromEntries(
        PRAYERS.map((p) => [p, r.int(jamaatIn[p], dr.mosqueMode.jamaatOffsets[p], LIMITS.jamaatOffsetMinutes, `reminders.mosqueMode.jamaatOffsets.${p}`)]),
      ) as Record<Prayer, number>,
    },
    jumuah: {
      enabled: r.bool(jumIn.enabled, dr.jumuah.enabled, "reminders.jumuah.enabled"),
      earlyReminder: r.bool(jumIn.earlyReminder, dr.jumuah.earlyReminder, "reminders.jumuah.earlyReminder"),
      earlyReminderMinutes: r.int(jumIn.earlyReminderMinutes, dr.jumuah.earlyReminderMinutes, LIMITS.jumuahReminderMinutes, "reminders.jumuah.earlyReminderMinutes"),
    },
  };

  const locIn = r.obj(root.location, "location");
  const dispIn = r.obj(root.display, "display");
  const sysIn = r.obj(root.system, "system");
  const pillIn = r.obj(dispIn.pillStyle, "display.pillStyle");
  const dp = d.display.pillStyle;
  const HEX = /^#[0-9a-fA-F]{6}$/;

  const settings: Settings = {
    calc,
    reminders,
    adhanFile: r.nullableStr(root.adhanFile, "adhanFile"),
    hijriOffsetDays: r.int(root.hijriOffsetDays, d.hijriOffsetDays, LIMITS.hijriOffsetDays, "hijriOffsetDays"),
    ramadanMode: r.oneOf(root.ramadanMode, ["auto", "on", "off"] as const, d.ramadanMode, "ramadanMode"),
    location: { autoLocate: r.bool(locIn.autoLocate, d.location.autoLocate, "location.autoLocate") },
    display: {
      timeFormat: r.oneOf(dispIn.timeFormat, ["24h", "12h"] as const, d.display.timeFormat, "display.timeFormat"),
      themeMode: r.oneOf(dispIn.themeMode, ["system", "light", "dark"] as const, d.display.themeMode, "display.themeMode"),
      theme: r.str(dispIn.theme, d.display.theme, /^[a-z0-9][a-z0-9-]{0,39}$/, "display.theme"),
      trayIconStyle: r.oneOf(dispIn.trayIconStyle, ["digits", "ring"] as const, d.display.trayIconStyle, "display.trayIconStyle"),
      pillEnabled: r.bool(dispIn.pillEnabled, d.display.pillEnabled, "display.pillEnabled"),
      pillPosition: r.point(dispIn.pillPosition, "display.pillPosition"),
      pillStyle: {
        colors: r.oneOf(pillIn.colors, ["theme", "custom"] as const, dp.colors, "display.pillStyle.colors"),
        background: r.str(pillIn.background, dp.background, HEX, "display.pillStyle.background"),
        text: r.str(pillIn.text, dp.text, HEX, "display.pillStyle.text"),
        font: r.oneOf(pillIn.font, ["theme", "segoe", "georgia", "consolas"] as const, dp.font, "display.pillStyle.font"),
        size: r.oneOf(pillIn.size, ["small", "medium", "large"] as const, dp.size, "display.pillStyle.size"),
        bold: r.bool(pillIn.bold, dp.bold, "display.pillStyle.bold"),
        blob: r.bool(pillIn.blob, dp.blob, "display.pillStyle.blob"),
        blobColor: r.str(pillIn.blobColor, dp.blobColor, HEX, "display.pillStyle.blobColor"),
      },
    },
    system: { autostart: r.bool(sysIn.autostart, d.system.autostart, "system.autostart") },
  };
  return { settings, issues: r.issues };
}

// ---------------------------------------------------------------------------
// Versions and migrations

/**
 * One function per version step: MIGRATIONS[n] turns version-n data into version n+1.
 * Version 1 is the first released shape, so there are none yet. When the shape changes:
 * bump CURRENT_SETTINGS_VERSION and add MIGRATIONS[old] here, with a test.
 */
export type Migration = (data: Obj) => Obj;
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export interface LoadedSettings {
  settings: Settings;
  issues: string[];
  /** Set when the stored document was an older version and has been upgraded. */
  migratedFrom?: number;
}

/**
 * Reads a stored settings document (already JSON-parsed) of any version into current Settings.
 * Never throws.
 */
export function loadSettings(
  stored: unknown,
  options: { currentVersion?: number; migrations?: Readonly<Record<number, Migration>> } = {},
): LoadedSettings {
  const current = options.currentVersion ?? CURRENT_SETTINGS_VERSION;
  const migrations = options.migrations ?? MIGRATIONS;

  if (stored === undefined || stored === null) {
    return { settings: normalizeSettings(undefined).settings, issues: [] };
  }
  if (!isObj(stored) || !Number.isInteger(stored.schemaVersion) || (stored.schemaVersion as number) < 1) {
    return { settings: normalizeSettings(undefined).settings, issues: ["settings document unreadable; using defaults"] };
  }

  const version = stored.schemaVersion as number;
  let data: unknown = stored.data;
  const pre: string[] = [];
  let migratedFrom: number | undefined;

  if (version > current) {
    pre.push(`settings are from a newer version of Waqt (v${version}); reading what this version understands`);
  } else if (version < current) {
    let v = version;
    while (v < current) {
      const step = migrations[v];
      if (!step) {
        pre.push(`no upgrade from settings v${v}; using defaults where needed`);
        break;
      }
      data = step(isObj(data) ? data : {});
      v++;
    }
    migratedFrom = version;
  }

  const { settings, issues } = normalizeSettings(data);
  return { settings, issues: [...pre, ...issues], ...(migratedFrom !== undefined ? { migratedFrom } : {}) };
}

/** The document to store. */
export function toSettingsDocument(settings: Settings): SettingsDocument {
  return { schemaVersion: CURRENT_SETTINGS_VERSION, data: settings };
}

/** Nudge the Hijri offset (tray menu ±), staying within −2…+2. */
export function adjustHijriOffset(settings: Settings, delta: number): Settings {
  const { min, max } = LIMITS.hijriOffsetDays;
  const hijriOffsetDays = Math.min(max, Math.max(min, settings.hijriOffsetDays + delta));
  return { ...settings, hijriOffsetDays };
}
