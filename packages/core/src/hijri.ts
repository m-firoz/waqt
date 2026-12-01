/**
 * Hijri date from the JavaScript built-in Umm al-Qura calendar (Intl), with a manual day offset
 * for local moon sighting. Month names come from our own table so the text is the same on every
 * ICU version (Node, WebView2).
 */
import type { DaySchedule } from "./schedule";
import type { RamadanMode } from "./settings";
import { addDays, localDateOf } from "./time";

export const HIJRI_MONTHS = [
  "Muharram",
  "Safar",
  "Rabi al-Awwal",
  "Rabi al-Thani",
  "Jumada al-Ula",
  "Jumada al-Akhirah",
  "Rajab",
  "Shaban",
  "Ramadan",
  "Shawwal",
  "Dhu al-Qadah",
  "Dhu al-Hijjah",
] as const;

export interface HijriDate {
  day: number;
  /** 1 = Muharram … 9 = Ramadan … 12 = Dhu al-Hijjah. */
  month: number;
  year: number;
  monthName: string;
  /** e.g. "21 Jumada al-Akhirah 1448" */
  label: string;
}

const formatter = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  timeZone: "UTC",
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

/** True if this JavaScript engine supports the Umm al-Qura calendar (checked once by the app at startup). */
export function isHijriSupported(): boolean {
  return formatter.resolvedOptions().calendar === "islamic-umalqura";
}

/**
 * The Hijri date for a Gregorian date (YYYY-MM-DD), shifted by `offsetDays`
 * (e.g. −1 when Bangladesh starts the month a day after Saudi Arabia).
 */
export function hijriFromGregorian(date: string, offsetDays = 0): HijriDate {
  const shifted = addDays(date, offsetDays);
  const parts = formatter.formatToParts(new Date(`${shifted}T12:00:00Z`));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const day = get("day");
  const month = get("month");
  const year = get("year");
  const monthName = HIJRI_MONTHS[month - 1];
  return { day, month, year, monthName, label: `${day} ${monthName} ${year}` };
}

export interface HijriNow {
  /** The Hijri date right now. It moves to the next day at Maghrib, as the Islamic day starts at sunset. */
  date: HijriDate;
  /** Show "Moon sighting tonight — check the date tomorrow": all through the 29th, including its evening. */
  moonSightingHint: boolean;
}

/**
 * The Hijri date at `now` for the location of `schedules` (which must include the schedule for
 * today's local date).
 */
export function hijriAt(now: Date, schedules: readonly DaySchedule[], offsetDays: number): HijriNow {
  const tz = schedules[0]?.tz;
  if (!tz) throw new Error("hijriAt needs at least one schedule");
  const today = localDateOf(now, tz);
  const schedule = schedules.find((s) => s.date === today);
  if (!schedule) throw new Error(`hijriAt needs the schedule for ${today}`);

  const daytime = hijriFromGregorian(today, offsetDays);
  const afterMaghrib = now.getTime() >= schedule.times.maghrib.getTime();
  const date = afterMaghrib ? hijriFromGregorian(addDays(today, 1), offsetDays) : daytime;
  return { date, moonSightingHint: daytime.day === 29 };
}

/** Whether Ramadan mode is on: the manual override wins; otherwise the Hijri month decides. */
export function isRamadan(hijri: HijriDate, mode: RamadanMode): boolean {
  if (mode === "on") return true;
  if (mode === "off") return false;
  return hijri.month === 9;
}
