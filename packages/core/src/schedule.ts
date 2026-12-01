import {
  CalculationMethod,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PolarCircleResolution,
  PrayerTimes,
} from "adhan";
import type { CalcSettings } from "./calcSettings";
import type { Prayer } from "./prayers";
import {
  addDays,
  addMinutes,
  isValidInstant,
  isValidLocalDate,
  isValidTimeZone,
  localDateOf,
  maxDate,
  roundToMinute,
  weekdayOf,
} from "./time";

/** Where to calculate for. `tz` is an IANA zone; times are shown in this zone, not the PC's. */
export interface PrayerLocation {
  name: string;
  lat: number;
  lng: number;
  tz: string;
}

/** A span of time [start, end). */
export interface TimeSpan {
  start: Date;
  end: Date;
}

export interface PrayerWindow extends TimeSpan {
  prayer: Prayer;
}

export type ForbiddenKind = "sunrise" | "zawal" | "sunset";

export interface ForbiddenBand extends TimeSpan {
  kind: ForbiddenKind;
}

/** The night after this day's Maghrib: sunset → next sunrise, split into three equal thirds. */
export interface Night extends TimeSpan {
  /** When each third ends: [end of 1st, end of 2nd, end of 3rd (= next sunrise)]. */
  thirdEnds: [Date, Date, Date];
}

export interface DaySchedule {
  /** Local date (YYYY-MM-DD) in the location's time zone. */
  date: string;
  tz: string;
  isFriday: boolean;
  /** Raw times for this date (after adjustments). */
  times: {
    fajr: Date;
    sunrise: Date;
    dhuhr: Date;
    asr: Date;
    maghrib: Date;
    isha: Date;
  };
  /** Each prayer's start and end. Isha ends at the next day's Fajr. */
  windows: Record<Prayer, PrayerWindow>;
  /** Forbidden bands in time order; bands set to 0 minutes are left out. */
  forbidden: ForbiddenBand[];
  night: Night;
  /** Last third of the night until the next Fajr (display only). Null if that span is empty. */
  tahajjud: TimeSpan | null;
}

export type ScheduleErrorCode =
  | "invalid-date"
  | "invalid-location"
  | "invalid-timezone"
  | "unresolvable";

export class ScheduleError extends Error {
  constructor(
    public readonly code: ScheduleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ScheduleError";
  }
}

interface SolarDay {
  fajr: Date;
  sunrise: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
}

function buildParams(settings: CalcSettings, coords: Coordinates) {
  const params = CalculationMethod[settings.method]();
  params.madhab = settings.madhab === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule =
    settings.highLatitudeRule === "recommended"
      ? HighLatitudeRule.recommended(coords)
      : settings.highLatitudeRule;
  params.polarCircleResolution = PolarCircleResolution.AqrabBalad;
  params.adjustments = { ...settings.adjustments };
  return params;
}

/**
 * adhan-js 4.4.6 reads the calendar day from a Date's *host-local* fields and returns UTC
 * instants for that solar day. To stay independent of the PC's time zone (and correct near the
 * date line), we try the neighbouring days too and keep the solar day whose Dhuhr falls on
 * `date` in the location's zone. All six times come from that one solar day, so a late Isha
 * that falls after local midnight still belongs to `date`.
 */
function solarDayFor(
  date: string,
  location: PrayerLocation,
  settings: CalcSettings,
): SolarDay {
  const coords = new Coordinates(location.lat, location.lng);
  const params = buildParams(settings, coords);
  for (const offset of [0, -1, 1]) {
    const [y, m, d] = addDays(date, offset).split("-").map(Number);
    // Local noon avoids any DST gap at midnight on the host clock.
    const pt = new PrayerTimes(coords, new Date(y, m - 1, d, 12), params);
    const day: SolarDay = {
      fajr: pt.fajr,
      sunrise: pt.sunrise,
      dhuhr: pt.dhuhr,
      asr: pt.asr,
      maghrib: pt.maghrib,
      isha: pt.isha,
    };
    if (!Object.values(day).every(isValidInstant)) continue;
    if (localDateOf(day.dhuhr, location.tz) !== date) continue;
    // Near the poles adhan's fallback can return times out of order (e.g. Asr before Dhuhr).
    // Showing those would be wrong, so treat them as "can't calculate here".
    if (!isInOrder(day)) break;
    return day;
  }
  throw new ScheduleError(
    "unresolvable",
    `Prayer times can't be calculated for ${location.name} on ${date}.`,
  );
}

function isInOrder(d: SolarDay): boolean {
  const seq = [d.fajr, d.sunrise, d.dhuhr, d.asr, d.maghrib, d.isha].map((x) => x.getTime());
  return seq.every((t, i) => i === 0 || seq[i - 1] < t);
}

function span(start: Date, end: Date): TimeSpan {
  // A span never runs backwards (can happen with extreme adjustments or high latitudes).
  return { start, end: maxDate(start, end) };
}

function validate(date: string, location: PrayerLocation) {
  if (!isValidLocalDate(date)) {
    throw new ScheduleError("invalid-date", `Not a valid date: "${date}"`);
  }
  if (
    !Number.isFinite(location.lat) ||
    !Number.isFinite(location.lng) ||
    Math.abs(location.lat) > 90 ||
    Math.abs(location.lng) > 180
  ) {
    throw new ScheduleError(
      "invalid-location",
      `Invalid coordinates: ${location.lat}, ${location.lng}`,
    );
  }
  if (!isValidTimeZone(location.tz)) {
    throw new ScheduleError("invalid-timezone", `Unknown time zone: "${location.tz}"`);
  }
}

/**
 * Builds the full schedule for one local date at a location: prayer windows, forbidden bands,
 * the night's thirds and the Tahajjud span. Pure: depends only on its arguments.
 */
export function getDaySchedule(
  date: string,
  location: PrayerLocation,
  settings: CalcSettings,
): DaySchedule {
  validate(date, location);
  const today = solarDayFor(date, location, settings);
  const tomorrow = solarDayFor(addDays(date, 1), location, settings);
  const f = settings.forbiddenMinutes;

  // Asr's usable time ends where the sunset forbidden band begins.
  const sunsetBandStart = addMinutes(today.maghrib, -Math.max(0, f.sunset));

  const win = (prayer: Prayer, start: Date, end: Date): PrayerWindow => ({
    prayer,
    ...span(start, end),
  });

  const windows: Record<Prayer, PrayerWindow> = {
    fajr: win("fajr", today.fajr, today.sunrise),
    dhuhr: win("dhuhr", today.dhuhr, today.asr),
    asr: win("asr", today.asr, sunsetBandStart),
    maghrib: win("maghrib", today.maghrib, today.isha),
    isha: win("isha", today.isha, tomorrow.fajr),
  };

  const forbidden: ForbiddenBand[] = [];
  if (f.sunrise > 0) {
    forbidden.push({
      kind: "sunrise",
      ...span(today.sunrise, addMinutes(today.sunrise, f.sunrise)),
    });
  }
  if (f.zawal > 0) {
    forbidden.push({
      kind: "zawal",
      ...span(addMinutes(today.dhuhr, -f.zawal), today.dhuhr),
    });
  }
  if (f.sunset > 0) {
    forbidden.push({ kind: "sunset", ...span(sunsetBandStart, today.maghrib) });
  }

  // Night = this day's sunset (Maghrib) → next sunrise, in three equal thirds.
  const nightStart = today.maghrib.getTime();
  const nightEnd = tomorrow.sunrise.getTime();
  const third = (nightEnd - nightStart) / 3;
  const night: Night = {
    start: today.maghrib,
    end: tomorrow.sunrise,
    thirdEnds: [
      roundToMinute(nightStart + third),
      roundToMinute(nightStart + 2 * third),
      tomorrow.sunrise,
    ],
  };

  const lastThirdStart = night.thirdEnds[1];
  const tahajjud =
    lastThirdStart.getTime() < tomorrow.fajr.getTime()
      ? { start: lastThirdStart, end: tomorrow.fajr }
      : null;

  return {
    date,
    tz: location.tz,
    isFriday: weekdayOf(date) === 5,
    times: { ...today },
    windows,
    forbidden,
    night,
    tahajjud,
  };
}
