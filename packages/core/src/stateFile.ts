/**
 * The content of `%APPDATA%\Waqt\state.json` (spec §11): Waqt's live state for add-ons such
 * as the v1.1 Claude Code mod. Small and stable: new fields may be added, existing ones keep
 * their meaning. Pure: the app writes the file.
 */
import type { PillState } from "./pill";
import { prayerName } from "./pill";
import { PRAYERS, type Prayer } from "./prayers";
import { prayerKey } from "./log";
import { closingSegments, type ReminderSettings } from "./reminders";
import type { DaySchedule, ForbiddenKind, PrayerLocation } from "./schedule";

export const STATE_FILE_VERSION = 1 as const;

export interface StateFile {
  version: typeof STATE_FILE_VERSION;
  /** When this was written (UTC, ISO 8601). */
  updatedAt: string;
  /** null until a location is known. */
  location: { name: string; tz: string } | null;
  /** e.g. "10 Jumada al-Akhirah 1448", or null if unavailable. */
  hijri: string | null;
  /** The prayer whose time is running now (ticked or not); null between prayers. */
  current: {
    prayer: Prayer;
    /** "Jumu'ah" on Fridays when Jumu'ah mode is on. */
    name: string;
    /** "closing" from the end-tone moment (e.g. 20 min before the end) onwards. */
    status: "open" | "closing";
    endsAt: string;
    prayed: boolean;
  } | null;
  /** The next prayer to start. */
  next: { prayer: Prayer; name: string; startsAt: string } | null;
  /** A forbidden (makruh) time happening now. */
  forbidden: { kind: ForbiddenKind; endsAt: string } | null;
  /** In the last third of the night (best time for Tahajjud). */
  tahajjud: boolean;
  /** Ramadan mode is on (auto or manual). */
  ramadan: boolean;
  /** Exactly what the pill shows. */
  label: string;
}

export interface StateFileInput {
  now: Date;
  /** null if no location is known yet. */
  location: PrayerLocation | null;
  schedules: readonly DaySchedule[];
  settings: ReminderSettings;
  prayed: ReadonlySet<string>;
  pill: PillState;
  hijriLabel: string | null;
  ramadan: boolean;
}

const iso = (d: Date) => d.toISOString();
const within = (now: Date, start: Date, end: Date) => now >= start && now < end;

export function buildStateFile(input: StateFileInput): StateFile {
  const { now, location, schedules, settings, prayed, pill } = input;
  const base = {
    version: STATE_FILE_VERSION,
    updatedAt: iso(now),
    hijri: input.hijriLabel,
    ramadan: input.ramadan,
    label: pill.label,
  };
  if (!location) return { ...base, location: null, current: null, next: null, forbidden: null, tahajjud: false };

  let current: StateFile["current"] = null;
  let next: { prayer: Prayer; name: string; start: Date } | null = null;
  let forbidden: StateFile["forbidden"] = null;
  let tahajjud = false;
  const warnMs = settings.endWarningMinutes * 60_000;

  for (const s of schedules) {
    for (const prayer of PRAYERS) {
      const w = s.windows[prayer];
      if (within(now, w.start, w.end) && !current) {
        const closing = closingSegments(s, prayer).some((seg) => now.getTime() >= seg.end.getTime() - warnMs && now < seg.end);
        current = {
          prayer,
          name: prayerName(prayer, s, settings),
          status: closing ? "closing" : "open",
          endsAt: iso(w.end),
          prayed: prayed.has(prayerKey(s.date, prayer)),
        };
      }
      if (w.start > now && (!next || w.start < next.start)) next = { prayer, name: prayerName(prayer, s, settings), start: w.start };
    }
    for (const b of s.forbidden) if (within(now, b.start, b.end)) forbidden = { kind: b.kind, endsAt: iso(b.end) };
    if (s.tahajjud && within(now, s.tahajjud.start, s.tahajjud.end)) tahajjud = true;
  }

  return {
    ...base,
    location: { name: location.name, tz: location.tz },
    current,
    next: next ? { prayer: next.prayer, name: next.name, startsAt: iso(next.start) } : null,
    forbidden,
    tahajjud,
  };
}

/** True if two states differ in anything but `updatedAt` (so the file is rewritten only on change). */
export function stateChanged(a: StateFile | null, b: StateFile): boolean {
  if (!a) return true;
  return JSON.stringify({ ...a, updatedAt: "" }) !== JSON.stringify({ ...b, updatedAt: "" });
}
