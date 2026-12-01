import type { Prayer } from "./prayers";
import type { DaySchedule } from "./schedule";

/**
 * The prayer log is append-only. A prayer with no events is simply blank — Waqt never
 * writes "missed". `unmarked` undoes a tick. Any past prayer can be ticked at any time.
 */
export type PrayerEventType = "prayed" | "unmarked";

export interface PrayerEvent {
  prayer: Prayer;
  /** Local date (YYYY-MM-DD) the prayer belongs to; Isha after midnight belongs to the day before. */
  prayerDate: string;
  type: PrayerEventType;
  occurredAt: Date;
}

/** Key for "this prayer on this date", used in prayed sets. */
export function prayerKey(prayerDate: string, prayer: Prayer): string {
  return `${prayerDate}|${prayer}`;
}

/**
 * Reduces the event log to the set of prayers currently ticked: for each prayer/date the latest
 * event (by occurredAt; for equal times, the later one in the list) decides.
 */
export function prayedSet(events: readonly PrayerEvent[]): Set<string> {
  const latest = new Map<string, PrayerEvent>();
  for (const e of events) {
    const key = prayerKey(e.prayerDate, e.prayer);
    const prev = latest.get(key);
    if (!prev || e.occurredAt.getTime() >= prev.occurredAt.getTime()) latest.set(key, e);
  }
  const set = new Set<string>();
  for (const [key, e] of latest) if (e.type === "prayed") set.add(key);
  return set;
}

/** A prayer can be ticked (or unticked) once its window has opened — no limit on how long ago. */
export function canTick(schedule: DaySchedule, prayer: Prayer, now: Date): boolean {
  return now.getTime() >= schedule.windows[prayer].start.getTime();
}
