/**
 * Panel wording in one place (English for v1; kept together so Bangla can be added later).
 * Pill/tray wording lives in @waqt/core (STRINGS).
 */
import type { ForbiddenKind, HighLatitudeRuleId, Madhab, Prayer, RamadanMode, StartTone, ThemeMode, TimeFormat, TrayIconStyle } from "@waqt/core";

export const TEXT = {
  tabs: { today: "Today", log: "Log", settings: "Settings" },
  today: {
    next: "Next",
    now: "Now",
    prayed: "Prayed",
    tick: "Mark prayed",
    untick: "Undo",
    notYet: "Not yet",
    lastNight: "last night",
    thirds: (first: string, second: string) => `1st third ends ${first} · 2nd third ends ${second}`,
    forbidden: (kind: ForbiddenKind) => `Don't pray — ${kind === "zawal" ? "zawal" : kind}`,
    tahajjud: "Tahajjud · last third of the night",
    ramadan: "Ramadan",
    moonHint: "Moon sighting tonight — check the date tomorrow",
    noLocation: "Choose a location to see prayer times.",
  },
  log: {
    earlier: "‹ Earlier",
    later: "Later ›",
    hint: "Tick any prayer whose time has started — today or any earlier day. Blank just means not ticked.",
    cellTicked: (name: string, date: string) => `${name}, ${date}: prayed. Click to undo.`,
    cellBlank: (name: string, date: string) => `${name}, ${date}: not ticked. Click to mark prayed.`,
    cellFuture: (name: string, date: string) => `${name}, ${date}: not started yet.`,
  },
  settings: {
    prayerTimes: "Prayer times",
    method: "Calculation method",
    madhab: "Asr (madhab)",
    madhabs: { hanafi: "Hanafi (later Asr)", shafi: "Shafi'i, Maliki, Hanbali (earlier Asr)" } satisfies Record<Madhab, string>,
    highLat: "High-latitude rule",
    highLatRules: {
      recommended: "Recommended for the location",
      middleofthenight: "Middle of the night",
      seventhofthenight: "Seventh of the night",
      twilightangle: "Twilight angle",
    } satisfies Record<HighLatitudeRuleId, string>,
    adjustments: "Adjust times (minutes, + later / − earlier)",
    adjustmentsHint: "Use these to match a local timetable, e.g. Islamic Foundation Bangladesh.",
    sunrise: "Sunrise",
    forbidden: "Forbidden times (minutes)",
    forbiddenBands: { sunrise: "After sunrise", zawal: "Before Dhuhr (zawal)", sunset: "Before Maghrib (sunset)" } satisfies Record<ForbiddenKind, string>,

    reminders: "Reminders",
    startTone: "When a prayer starts",
    startTones: { adhan: "Adhan (your own file)", notification: "Short tone", silent: "Silent" } satisfies Record<StartTone, string>,
    adhanFile: "Adhan file",
    noAdhanFile: "None chosen — the short tone plays instead",
    choose: "Choose…",
    clear: "Clear",
    test: "Test",
    stop: "Stop",
    endWarning: "End tone, minutes before a prayer's time ends",
    testSounds: "Test sounds",
    soundNames: { start: "Start tone", end: "End tone", chime: "Chime" },
    mosque: "Mosque mode",
    mosqueOn: "Chime before going to the mosque",
    preReminder: "Minutes before",
    jamaat: "Jamaat, minutes after the prayer starts (0 = none)",
    jumuah: "Jumu'ah (Fridays)",
    jumuahOn: "Call Dhuhr Jumu'ah on Fridays",
    jumuahEarly: "Early chime before Jumu'ah",
    jumuahMinutes: "Minutes before",

    calendar: "Hijri and Ramadan",
    hijriOffset: "Hijri date adjustment (days)",
    ramadan: "Ramadan mode",
    ramadanModes: { auto: "Automatic (Hijri month 9)", on: "Always on", off: "Off" } satisfies Record<RamadanMode, string>,

    display: "Display",
    timeFormat: "Time format",
    timeFormats: { "24h": "24-hour (17:30)", "12h": "12-hour (5:30 pm)" } satisfies Record<TimeFormat, string>,
    themeMode: "Light or dark",
    themeModes: { system: "Follow Windows", light: "Light", dark: "Dark" } satisfies Record<ThemeMode, string>,
    theme: "Theme",
    themes: { calm: "Calm", "8bit": "8-bit" } as Record<string, string>,
    trayIcon: "Tray icon",
    trayIcons: { digits: "Minutes left", ring: "Progress ring" } satisfies Record<TrayIconStyle, string>,
    pill: "Show the floating pill",

    system: "System",
    autostart: "Start Waqt when Windows starts",
    autostartDev: "(only applies to the installed app)",
  },
} as const;

export const PRAYER_NAMES: Record<Prayer, string> = { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" };
