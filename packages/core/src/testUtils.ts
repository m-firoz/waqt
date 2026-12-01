// Shared helpers for tests only (not exported from the package).
import { DateTime } from "luxon";
import type { PrayerLocation } from "./schedule";

export const DHAKA: PrayerLocation = { name: "Dhaka", lat: 23.8103, lng: 90.4125, tz: "Asia/Dhaka" };

/** A Dhaka-local moment, e.g. at("2026-12-01", "15:40") or at("2026-12-01", "15:34:30"). */
export function at(date: string, time: string, tz = DHAKA.tz): Date {
  return DateTime.fromISO(`${date}T${time}`, { zone: tz }).toJSDate();
}

/** "yyyy-MM-dd HH:mm" in Dhaka. */
export function local(d: Date, tz = DHAKA.tz): string {
  return DateTime.fromJSDate(d, { zone: tz }).toFormat("yyyy-MM-dd HH:mm");
}
