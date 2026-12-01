import type { CalcSettings } from "./calcSettings";
import { prayerKey } from "./log";
import { PRAYERS, type Prayer } from "./prayers";
import { getDaySchedule, type DaySchedule, type PrayerLocation } from "./schedule";
import { addDays, addMinutes, localDateOf } from "./time";

export type StartTone = "adhan" | "notification" | "silent";

export interface ReminderSettings {
  /** Sound when a prayer window opens. */
  startTone: StartTone;
  /** How long before a window (or an Isha third) ends the end tone plays. */
  endWarningMinutes: number;
  mosqueMode: {
    enabled: boolean;
    /** Chime this many minutes before the window opens (or before the jamaat time, if one is set). */
    preReminderMinutes: number;
    /** Jamaat time as minutes after the window opens; 0 = no jamaat offset. */
    jamaatOffsets: Record<Prayer, number>;
  };
  jumuah: {
    /** On Fridays, call Dhuhr "Jumu'ah". */
    enabled: boolean;
    /** Extra chime before Jumu'ah. */
    earlyReminder: boolean;
    earlyReminderMinutes: number;
  };
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  startTone: "notification",
  endWarningMinutes: 20,
  mosqueMode: {
    enabled: false,
    preReminderMinutes: 10,
    jamaatOffsets: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  },
  jumuah: { enabled: true, earlyReminder: true, earlyReminderMinutes: 30 },
};

/** The four distinct sounds Waqt can make. */
export type Sound = "adhan" | "notification" | "end" | "chime";

export type ReminderEventKind = "window-open" | "closing" | "mosque-pre" | "jumuah-early";

export interface ReminderEvent {
  id: string;
  kind: ReminderEventKind;
  prayer: Prayer;
  prayerDate: string;
  at: Date;
  sound: Sound;
  /** For Isha closing warnings: which third of the night is ending. */
  third?: 1 | 2;
}

/** A sound that fired more than this long ago is stale and never plays (sleep, hibernate, a stalled timer). */
export const STALE_AFTER_MS = 2 * 60_000;

/**
 * The parts of a prayer window that each get an end-tone warning.
 * Most prayers: the window's end. Isha: the end of the 1st and 2nd thirds of the night
 * (the end of the 3rd third is covered by Fajr's own end tone). Ends that fall outside
 * the window are dropped.
 */
export function closingSegments(
  schedule: DaySchedule,
  prayer: Prayer,
): { end: Date; third?: 1 | 2 }[] {
  const w = schedule.windows[prayer];
  if (prayer !== "isha") return [{ end: w.end }];
  const [t1, t2] = schedule.night.thirdEnds;
  return [
    { end: t1, third: 1 as const },
    { end: t2, third: 2 as const },
  ].filter((s) => s.end > w.start && s.end <= w.end);
}

/** Every sound-making moment for the given days, in time order. Pure. */
export function getReminderEvents(
  schedules: readonly DaySchedule[],
  settings: ReminderSettings,
): ReminderEvent[] {
  const events: ReminderEvent[] = [];
  const warn = settings.endWarningMinutes;

  for (const s of schedules) {
    for (const prayer of PRAYERS) {
      const w = s.windows[prayer];
      const base = { prayer, prayerDate: s.date };
      const id = (kind: ReminderEventKind, extra = "") => `${s.date}|${prayer}|${kind}${extra}`;

      if (settings.startTone !== "silent") {
        events.push({ ...base, id: id("window-open"), kind: "window-open", at: w.start, sound: settings.startTone });
      }

      for (const seg of closingSegments(s, prayer)) {
        const at = addMinutes(seg.end, -warn);
        // Very short window: the warning moment would come before the window even opens.
        // Then there's no end tone; the pill goes straight to amber instead.
        if (at <= w.start) continue;
        events.push({
          ...base,
          id: id("closing", seg.third ? `|${seg.third}` : ""),
          kind: "closing",
          at,
          sound: "end",
          ...(seg.third ? { third: seg.third } : {}),
        });
      }

      if (settings.mosqueMode.enabled) {
        const jamaat = addMinutes(w.start, Math.max(0, settings.mosqueMode.jamaatOffsets[prayer] ?? 0));
        events.push({
          ...base,
          id: id("mosque-pre"),
          kind: "mosque-pre",
          at: addMinutes(jamaat, -settings.mosqueMode.preReminderMinutes),
          sound: "chime",
        });
      }

      if (prayer === "dhuhr" && s.isFriday && settings.jumuah.enabled && settings.jumuah.earlyReminder) {
        events.push({
          ...base,
          id: id("jumuah-early"),
          kind: "jumuah-early",
          at: addMinutes(w.start, -settings.jumuah.earlyReminderMinutes),
          sound: "chime",
        });
      }
    }
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export interface ReminderInput {
  now: Date;
  /**
   * When the app last checked while the PC was unlocked and awake; null on first run.
   * Only events after this moment can sound — nothing from before is ever replayed.
   */
  lastCheckedAt: Date | null;
  /** Schedules around `now` (see getSchedulesAround). */
  schedules: readonly DaySchedule[];
  settings: ReminderSettings;
  /** Currently ticked prayers (see prayedSet). */
  prayed: ReadonlySet<string>;
  /** PC locked, asleep or hibernating. */
  isLocked: boolean;
}

/**
 * What to play right now. The desktop shell calls this on each tick (e.g. every few seconds)
 * and plays what comes back; the pill's text/colour comes from getPillState.
 *
 * Rules: no sounds while locked/asleep; nothing older than STALE_AFTER_MS; nothing for a
 * prayer that's already ticked; at most one of each sound per call.
 */
export function getReminderActions(input: ReminderInput): ReminderEvent[] {
  const { now, lastCheckedAt, isLocked, prayed } = input;
  if (isLocked || lastCheckedAt === null) return [];
  const due = getReminderEvents(input.schedules, input.settings).filter(
    (e) =>
      e.at > lastCheckedAt &&
      e.at <= now &&
      now.getTime() - e.at.getTime() <= STALE_AFTER_MS &&
      !prayed.has(prayerKey(e.prayerDate, e.prayer)),
  );
  // If two of the same sound are due together, play it once (keep the latest).
  const bySound = new Map<Sound, ReminderEvent>();
  for (const e of due) bySound.set(e.sound, e);
  return [...bySound.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Yesterday's, today's and tomorrow's schedules around `now` (local date in the location's zone). */
export function getSchedulesAround(
  now: Date,
  location: PrayerLocation,
  calc: CalcSettings,
): DaySchedule[] {
  const today = localDateOf(now, location.tz);
  return [-1, 0, 1].map((d) => getDaySchedule(addDays(today, d), location, calc));
}
