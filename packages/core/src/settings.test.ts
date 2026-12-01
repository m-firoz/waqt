import { describe, expect, it } from "vitest";
import {
  CURRENT_SETTINGS_VERSION,
  DEFAULT_SETTINGS,
  adjustHijriOffset,
  loadSettings,
  normalizeSettings,
  toSettingsDocument,
  type Migration,
} from "./index";

describe("defaults", () => {
  it("match the spec", () => {
    const s = DEFAULT_SETTINGS;
    expect(s.calc.method).toBe("Karachi");
    expect(s.calc.madhab).toBe("hanafi");
    expect(s.calc.forbiddenMinutes).toEqual({ sunrise: 15, zawal: 10, sunset: 15 });
    expect(s.reminders.startTone).toBe("notification");
    expect(s.reminders.endWarningMinutes).toBe(20);
    expect(s.reminders.mosqueMode.enabled).toBe(false);
    expect(s.reminders.mosqueMode.preReminderMinutes).toBe(10);
    expect(s.reminders.jumuah).toEqual({ enabled: true, earlyReminder: true, earlyReminderMinutes: 30 });
    expect(s.hijriOffsetDays).toBe(0);
    expect(s.ramadanMode).toBe("auto");
    expect(s.location.autoLocate).toBe(true);
    expect(s.display).toEqual({
      timeFormat: "24h",
      themeMode: "system",
      theme: "calm",
      trayIconStyle: "digits",
      pillEnabled: true,
      pillPosition: null,
      pillStyle: expect.objectContaining({ colors: "theme", blob: false }),
    });
    expect(s.system.autostart).toBe(true);
  });

  it("are valid by their own rules", () => {
    const { settings, issues } = normalizeSettings(DEFAULT_SETTINGS);
    expect(issues).toEqual([]);
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe("normalizeSettings", () => {
  it("keeps valid changes", () => {
    const input: typeof DEFAULT_SETTINGS = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    input.calc.method = "MuslimWorldLeague";
    input.calc.adjustments.fajr = -3;
    input.reminders.startTone = "adhan";
    input.adhanFile = "C:\\Users\\me\\adhan.mp3";
    input.hijriOffsetDays = -1;
    input.display.timeFormat = "12h";
    input.display.theme = "8bit";
    const { settings, issues } = normalizeSettings(input);
    expect(issues).toEqual([]);
    expect(settings).toEqual(input);
  });

  it("fills in anything missing from defaults", () => {
    const { settings, issues } = normalizeSettings({ calc: { madhab: "shafi" } });
    expect(issues).toEqual([]);
    expect(settings.calc.madhab).toBe("shafi");
    expect(settings.calc.method).toBe("Karachi");
    expect(settings.reminders).toEqual(DEFAULT_SETTINGS.reminders);
  });

  it("replaces invalid values with defaults and says why", () => {
    const { settings, issues } = normalizeSettings({
      calc: { method: "Atlantis", madhab: 7, adjustments: { fajr: 2.5 } },
      reminders: { startTone: "trumpet", mosqueMode: { enabled: "yes" } },
      display: { theme: "../../evil", trayIconStyle: "hexagon" },
      ramadanMode: "maybe",
    });
    expect(settings.calc.method).toBe("Karachi");
    expect(settings.calc.madhab).toBe("hanafi");
    expect(settings.calc.adjustments.fajr).toBe(0);
    expect(settings.reminders.startTone).toBe("notification");
    expect(settings.reminders.mosqueMode.enabled).toBe(false);
    expect(settings.display.theme).toBe("calm");
    expect(settings.display.trayIconStyle).toBe("digits");
    expect(settings.ramadanMode).toBe("auto");
    // method, madhab, adjustments.fajr, startTone, mosqueMode.enabled, theme, trayIconStyle, ramadanMode
    expect(issues).toHaveLength(8);
    expect(issues.some((i) => i.startsWith("calc.method"))).toBe(true);
  });

  it("clamps numbers that are out of range", () => {
    const { settings, issues } = normalizeSettings({
      hijriOffsetDays: 5,
      calc: { forbiddenMinutes: { sunset: -4 } },
      reminders: { endWarningMinutes: 500 },
    });
    expect(settings.hijriOffsetDays).toBe(2);
    expect(settings.calc.forbiddenMinutes.sunset).toBe(0);
    expect(settings.reminders.endWarningMinutes).toBe(120);
    expect(issues).toHaveLength(3);
  });

  it("drops unknown keys", () => {
    const { settings } = normalizeSettings({ hacked: true, calc: { extra: 1 } });
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it("survives complete garbage", () => {
    for (const junk of [null, 42, "settings", [], [1, 2]]) {
      const { settings } = normalizeSettings(junk);
      expect(settings).toEqual(DEFAULT_SETTINGS);
    }
  });

  it("keeps a valid pill position, including negative values (monitors left of the main one)", () => {
    expect(normalizeSettings({ display: { pillPosition: { x: -1500, y: 300 } } }).settings.display.pillPosition).toEqual({ x: -1500, y: 300 });
  });

  it("resets a damaged pill position to the default corner", () => {
    for (const bad of [{ x: 1.5, y: 2 }, { x: "10", y: 2 }, { x: 10 }, [10, 20], { x: 1e9, y: 0 }]) {
      const r = normalizeSettings({ display: { pillPosition: bad } });
      expect(r.settings.display.pillPosition).toBeNull();
      expect(r.issues).toHaveLength(1);
    }
  });

  it("reads settings saved before pillPosition existed", () => {
    const { settings, issues } = normalizeSettings({ display: { pillEnabled: false } });
    expect(settings.display.pillPosition).toBeNull();
    expect(settings.display.pillEnabled).toBe(false);
    expect(issues).toEqual([]);
  });

  it("accepts null or a path for the adhan file", () => {
    expect(normalizeSettings({ adhanFile: null }).settings.adhanFile).toBeNull();
    expect(normalizeSettings({ adhanFile: "" }).settings.adhanFile).toBeNull();
    expect(normalizeSettings({ adhanFile: "D:\\adhan.mp3" }).settings.adhanFile).toBe("D:\\adhan.mp3");
  });
});

describe("loadSettings and versions", () => {
  it("uses defaults on first run (nothing stored)", () => {
    expect(loadSettings(undefined)).toEqual({ settings: DEFAULT_SETTINGS, issues: [] });
    expect(loadSettings(null).settings).toEqual(DEFAULT_SETTINGS);
  });

  it("round-trips through the stored document (as JSON)", () => {
    const s = adjustHijriOffset(DEFAULT_SETTINGS, -1);
    const stored = JSON.parse(JSON.stringify(toSettingsDocument(s)));
    expect(stored.schemaVersion).toBe(CURRENT_SETTINGS_VERSION);
    expect(loadSettings(stored)).toEqual({ settings: s, issues: [] });
  });

  it("falls back to defaults for an unreadable document", () => {
    for (const bad of ["{oops", 3, { data: {} }, { schemaVersion: "1", data: {} }, { schemaVersion: 0, data: {} }]) {
      const r = loadSettings(bad);
      expect(r.settings).toEqual(DEFAULT_SETTINGS);
      expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it("upgrades older documents step by step through the migrations", () => {
    // Pretend we're at v3, with two past shape changes.
    const migrations: Record<number, Migration> = {
      // v1 → v2: "hijriOffset" was renamed to "hijriOffsetDays".
      1: ({ hijriOffset, ...rest }) => ({ ...rest, hijriOffsetDays: hijriOffset }),
      // v2 → v3: the 12-hour clock used to be a boolean.
      2: ({ use12h, ...rest }) => ({ ...rest, display: { ...(rest.display as object), timeFormat: use12h ? "12h" : "24h" } }),
    };
    const r = loadSettings({ schemaVersion: 1, data: { hijriOffset: -1, use12h: true } }, { currentVersion: 3, migrations });
    expect(r.migratedFrom).toBe(1);
    expect(r.issues).toEqual([]);
    expect(r.settings.hijriOffsetDays).toBe(-1);
    expect(r.settings.display.timeFormat).toBe("12h");
  });

  it("reports a missing migration step instead of crashing", () => {
    const r = loadSettings({ schemaVersion: 1, data: { hijriOffsetDays: 1 } }, { currentVersion: 2, migrations: {} });
    expect(r.settings.hijriOffsetDays).toBe(1);
    expect(r.issues[0]).toMatch(/no upgrade from settings v1/);
  });

  it("reads what it can from a newer version's document", () => {
    const r = loadSettings({ schemaVersion: CURRENT_SETTINGS_VERSION + 1, data: { hijriOffsetDays: 1, futureThing: true } });
    expect(r.settings.hijriOffsetDays).toBe(1);
    expect(r.issues[0]).toMatch(/newer version/);
  });
});

describe("adjustHijriOffset (tray ±)", () => {
  it("moves by one day and stays within −2…+2", () => {
    let s = DEFAULT_SETTINGS;
    s = adjustHijriOffset(s, -1);
    expect(s.hijriOffsetDays).toBe(-1);
    s = adjustHijriOffset(adjustHijriOffset(adjustHijriOffset(s, -1), -1), -1);
    expect(s.hijriOffsetDays).toBe(-2);
    s = adjustHijriOffset(s, 10);
    expect(s.hijriOffsetDays).toBe(2);
  });

  it("doesn't change the original settings object", () => {
    adjustHijriOffset(DEFAULT_SETTINGS, 1);
    expect(DEFAULT_SETTINGS.hijriOffsetDays).toBe(0);
  });
});

describe("pill style", () => {
  it("defaults to the theme's colours, medium bold text and no blob", () => {
    expect(normalizeSettings({}).settings.display.pillStyle).toEqual(DEFAULT_SETTINGS.display.pillStyle);
    expect(DEFAULT_SETTINGS.display.pillStyle).toMatchObject({ colors: "theme", size: "medium", bold: true, blob: false });
  });

  it("keeps valid custom choices", () => {
    const style = { colors: "custom", background: "#112233", text: "#FFEEDD", font: "georgia", size: "large", bold: false, blob: true, blobColor: "#00ff88" };
    const { settings, issues } = normalizeSettings({ display: { pillStyle: style } });
    expect(issues).toEqual([]);
    expect(settings.display.pillStyle).toEqual(style);
  });

  it("replaces bad colours and options with defaults, and says so", () => {
    const { settings, issues } = normalizeSettings({
      display: { pillStyle: { background: "red", text: "#12345", font: "comic", size: 3, blobColor: "url(x)" } },
    });
    const d = DEFAULT_SETTINGS.display.pillStyle;
    expect(settings.display.pillStyle).toMatchObject({ background: d.background, text: d.text, font: d.font, size: d.size, blobColor: d.blobColor });
    expect(issues).toHaveLength(5);
  });
});
