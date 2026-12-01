/**
 * What the panel shows: today's schedule as rows, and the week-by-week log grid.
 * Pure: the app passes in schedules, ticks and the current time.
 */
import type { CalcSettings } from "./calcSettings";
import { canTick, prayerKey } from "./log";
import { prayerName } from "./pill";
import { PRAYERS, type Prayer } from "./prayers";
import type { ReminderSettings } from "./reminders";
import { getDaySchedule, type DaySchedule, type ForbiddenKind, type PrayerLocation } from "./schedule";
import { addDays, localDateOf, weekdayOf } from "./time";

/** past: over · current: happening now · next: the next prayer to start · later: after that. */
export type RowState = "past" | "current" | "next" | "later";

export interface PrayerRow {
  type: "prayer";
  prayer: Prayer;
  /** The date the prayer belongs to (last night's Isha belongs to yesterday). */
  prayerDate: string;
  /** "Jumu'ah" for Dhuhr on Fridays when Jumu'ah mode is on. */
  name: string;
  start: Date;
  end: Date;
  state: RowState;
  prayed: boolean;
  canTick: boolean;
  /** Isha only: when the 1st and 2nd thirds of the night end. */
  thirdEnds?: [Date, Date];
  /** Isha carried over from yesterday (shown before Fajr). */
  fromYesterday?: boolean;
}

export interface BandRow {
  type: "forbidden";
  kind: ForbiddenKind;
  start: Date;
  end: Date;
  state: RowState;
}

export interface TahajjudRow {
  type: "tahajjud";
  start: Date;
  end: Date;
  state: RowState;
}

export type PanelRow = PrayerRow | BandRow | TahajjudRow;

function spanState(start: Date, end: Date, now: Date): RowState {
  if (now.getTime() >= end.getTime()) return "past";
  if (now.getTime() >= start.getTime()) return "current";
  return "later";
}

function prayerRow(s: DaySchedule, prayer: Prayer, now: Date, prayed: ReadonlySet<string>, settings: ReminderSettings): PrayerRow {
  const w = s.windows[prayer];
  return {
    type: "prayer",
    prayer,
    prayerDate: s.date,
    name: prayerName(prayer, s, settings),
    start: w.start,
    end: w.end,
    state: spanState(w.start, w.end, now),
    prayed: prayed.has(prayerKey(s.date, prayer)),
    canTick: canTick(s, prayer, now),
    ...(prayer === "isha" ? { thirdEnds: [s.night.thirdEnds[0], s.night.thirdEnds[1]] as [Date, Date] } : {}),
  };
}

/**
 * Today's rows in time order: prayers, forbidden bands and Tahajjud. Before Fajr, last
 * night's Isha comes first (it's still open). The first prayer that hasn't started is "next".
 */
export function getTodayRows(input: {
  now: Date;
  /** Must include yesterday and today (see getSchedulesAround). */
  schedules: readonly DaySchedule[];
  settings: ReminderSettings;
  prayed: ReadonlySet<string>;
}): { date: string; rows: PanelRow[] } {
  const { now, schedules, settings, prayed } = input;
  const tz = schedules[0]?.tz ?? "UTC";
  const date = localDateOf(now, tz);
  const today = schedules.find((s) => s.date === date);
  if (!today) return { date, rows: [] };
  const yesterday = schedules.find((s) => s.date === addDays(date, -1));

  const rows: PanelRow[] = [];
  if (yesterday && now < yesterday.windows.isha.end) {
    rows.push({ ...prayerRow(yesterday, "isha", now, prayed, settings), fromYesterday: true });
    // Last night's Tahajjud, if we're still before Fajr.
    if (yesterday.tahajjud) {
      rows.push({ type: "tahajjud", ...yesterday.tahajjud, state: spanState(yesterday.tahajjud.start, yesterday.tahajjud.end, now) });
    }
  }
  for (const p of PRAYERS) rows.push(prayerRow(today, p, now, prayed, settings));
  for (const b of today.forbidden) rows.push({ type: "forbidden", kind: b.kind, start: b.start, end: b.end, state: spanState(b.start, b.end, now) });
  if (today.tahajjud) rows.push({ type: "tahajjud", ...today.tahajjud, state: spanState(today.tahajjud.start, today.tahajjud.end, now) });

  rows.sort((a, b) => a.start.getTime() - b.start.getTime());
  const next = rows.find((r) => r.type === "prayer" && r.state === "later");
  if (next) next.state = "next";
  return { date, rows };
}

export interface LogCell {
  prayer: Prayer;
  prayed: boolean;
  /** False for prayers whose window hasn't opened yet. */
  canTick: boolean;
}

export interface LogDay {
  date: string;
  /** 1 = Monday … 7 = Sunday. */
  weekday: number;
  cells: LogCell[];
}

/**
 * A page of the log: `days` days ending at `endDate`, newest first. Every prayer whose window
 * has opened can be ticked or unticked, however long ago. Unticked stays blank ("missed" is
 * never recorded or shown).
 */
export function getLogPage(input: {
  endDate: string;
  days?: number;
  now: Date;
  location: PrayerLocation;
  calc: CalcSettings;
  prayed: ReadonlySet<string>;
}): LogDay[] {
  const { endDate, days = 7, now, location, calc, prayed } = input;
  const out: LogDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(endDate, -i);
    let schedule: DaySchedule | null = null;
    try {
      schedule = getDaySchedule(date, location, calc);
    } catch {
      schedule = null; // e.g. polar days: allow ticking past days anyway
    }
    out.push({
      date,
      weekday: weekdayOf(date),
      cells: PRAYERS.map((prayer) => ({
        prayer,
        prayed: prayed.has(prayerKey(date, prayer)),
        canTick: schedule ? canTick(schedule, prayer, now) : date < localDateOf(now, location.tz),
      })),
    });
  }
  return out;
}

/** Colour of the sky in the panel header: night, dawn (Fajr → just after sunrise), day, dusk (late Asr → Isha). */
export type SkyPhase = "night" | "dawn" | "day" | "dusk";

export interface SunPathMark {
  /** Stable id: a prayer name, or "third1" / "tahajjud" at night. */
  key: string;
  name: string;
  /** 0 … 1 across the strip. */
  x: number;
  /** Height on the arc: 1 = highest, 0 = horizon, below 0 = under it. */
  y: number;
  at: Date;
  state: RowState;
}

export interface SunPath {
  /** "day": Fajr to a little after Isha starts, the sun's arc. "night": sunset to sunrise, the moon's arc. */
  view: "day" | "night";
  marks: SunPathMark[];
  /** Where the sun or moon is now (clamped to the strip). */
  now: { x: number; y: number; body: "sun" | "moon" };
  phase: SkyPhase;
  /** Night view: the last third of the night (best time for Tahajjud), shaded. */
  band: { from: number; to: number } | null;
  /** The arc's height at any point across the strip, for drawing it. */
  heightAt: (x: number) => number;
}

/** How far below the horizon the day curve dips at the strip's ends. */
const NIGHT_DEPTH = 0.45;
const STRIP_BEFORE_FAJR_MS = 40 * 60_000;
const STRIP_AFTER_ISHA_MS = 60 * 60_000;
const DAWN_AFTER_SUNRISE_MS = 20 * 60_000;
const DUSK_BEFORE_SUNSET_MS = 40 * 60_000;

function markState(t: number, start: number, end: number): RowState {
  return t >= end ? "past" : t >= start ? "current" : "later";
}

function markNext(marks: SunPathMark[]) {
  const next = marks.find((m) => m.state === "later");
  if (next) next.state = "next";
}

/**
 * The sky strip at the top of the panel.
 * - Day view (Fajr until Isha starts): a strip from a little before Fajr to a little after Isha
 *   starts; the sun's arc above the horizon from sunrise to sunset, each prayer's start on it.
 * - Night view (from Isha until Fajr): sunset to sunrise, the moon's arc, with Isha, the end of
 *   the 1st third, Tahajjud (the last third, shaded) and Fajr.
 */
export function getSunPath(input: { now: Date; schedules: readonly DaySchedule[]; settings: ReminderSettings }): SunPath | null {
  const { now, schedules, settings } = input;
  const tz = schedules[0]?.tz ?? "UTC";
  const date = localDateOf(now, tz);
  const today = schedules.find((s) => s.date === date);
  if (!today) return null;
  const t = now.getTime();

  // Night view: after today's Isha starts, or before today's Fajr (then the night is yesterday's).
  const evening =
    t >= today.times.isha.getTime()
      ? today
      : t < today.times.fajr.getTime()
        ? schedules.find((s) => s.date === addDays(date, -1))
        : undefined;
  if (evening) {
    const start = evening.times.maghrib.getTime();
    const end = evening.night.end.getTime();
    const toX = (ms: number) => Math.min(1, Math.max(0, (ms - start) / (end - start)));
    const heightAt = (x: number) => Math.sin(Math.PI * x);
    const isha = evening.windows.isha;
    const [third1, third2] = evening.night.thirdEnds;
    const mark = (key: string, name: string, at: Date, until: Date): SunPathMark => {
      const x = toX(at.getTime());
      return { key, name, x, y: heightAt(x), at, state: markState(t, at.getTime(), until.getTime()) };
    };
    const marks = [
      mark("isha", prayerName("isha", evening, settings), isha.start, third1),
      mark("third1", "2nd third", third1, third2),
      mark("tahajjud", "Tahajjud", third2, isha.end),
      mark("fajr", "Fajr", isha.end, evening.night.end),
    ];
    markNext(marks);
    const nx = toX(t);
    return {
      view: "night",
      marks,
      now: { x: nx, y: heightAt(nx), body: "moon" },
      phase: t >= isha.end.getTime() ? "dawn" : "night",
      band: { from: toX(third2.getTime()), to: toX(isha.end.getTime()) },
      heightAt,
    };
  }

  const { sunrise, maghrib: sunset } = today.times;
  const start = today.times.fajr.getTime() - STRIP_BEFORE_FAJR_MS;
  const end = today.times.isha.getTime() + STRIP_AFTER_ISHA_MS;
  const toX = (ms: number) => Math.min(1, Math.max(0, (ms - start) / (end - start)));
  const rise = toX(sunrise.getTime());
  const set = toX(sunset.getTime());
  const heightAt = (x: number): number => {
    if (x >= rise && x <= set) return Math.sin((Math.PI * (x - rise)) / (set - rise));
    if (x < rise) return -NIGHT_DEPTH * Math.min(1, (rise - x) / rise);
    return -NIGHT_DEPTH * Math.min(1, (x - set) / (1 - set));
  };
  const marks = PRAYERS.map((prayer): SunPathMark => {
    const w = today.windows[prayer];
    const x = toX(w.start.getTime());
    return { key: prayer, name: prayerName(prayer, today, settings), x, y: heightAt(x), at: w.start, state: markState(t, w.start.getTime(), w.end.getTime()) };
  });
  markNext(marks);
  const nx = toX(t);
  const dayTime = t >= sunrise.getTime() && t < sunset.getTime();
  const phase: SkyPhase =
    t < sunrise.getTime() + DAWN_AFTER_SUNRISE_MS ? "dawn" : t >= sunset.getTime() - DUSK_BEFORE_SUNSET_MS ? "dusk" : "day";
  return { view: "day", marks, now: { x: nx, y: heightAt(nx), body: dayTime ? "sun" : "moon" }, phase, band: null, heightAt };
}
