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
