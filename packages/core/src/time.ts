import { DateTime, IANAZone } from "luxon";

const MINUTE_MS = 60_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isValidLocalDate(date: string): boolean {
  return DATE_RE.test(date) && DateTime.fromISO(date, { zone: "UTC" }).isValid;
}

/** True for a known IANA time zone name, e.g. "Asia/Dhaka". */
export function isValidTimeZone(tz: string): boolean {
  return IANAZone.isValidZone(tz);
}

/** The calendar date (YYYY-MM-DD) of an instant as seen in a time zone. */
export function localDateOf(instant: Date, tz: string): string {
  return DateTime.fromJSDate(instant, { zone: tz }).toISODate()!;
}

/** Add whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  return DateTime.fromISO(date, { zone: "UTC" }).plus({ days }).toISODate()!;
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return DateTime.fromISO(date, { zone: "UTC" }).weekday;
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * MINUTE_MS);
}

export function roundToMinute(ms: number): Date {
  return new Date(Math.round(ms / MINUTE_MS) * MINUTE_MS);
}

export function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

export function isValidInstant(d: Date): boolean {
  return Number.isFinite(d.getTime());
}
