import { afterEach, describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import {
  DEFAULT_CALC_SETTINGS,
  ScheduleError,
  getDaySchedule,
  localDateOf,
  type CalcSettings,
  type DaySchedule,
  type PrayerLocation,
} from "./index";

const DHAKA: PrayerLocation = { name: "Dhaka", lat: 23.8103, lng: 90.4125, tz: "Asia/Dhaka" };
const LONDON: PrayerLocation = { name: "London", lat: 51.5074, lng: -0.1278, tz: "Europe/London" };
const AUCKLAND: PrayerLocation = { name: "Auckland", lat: -36.8485, lng: 174.7633, tz: "Pacific/Auckland" };
const KIRITIMATI: PrayerLocation = { name: "Kiritimati", lat: 1.87, lng: -157.4, tz: "Pacific/Kiritimati" };
const TROMSO: PrayerLocation = { name: "Tromsø", lat: 69.6492, lng: 18.9553, tz: "Europe/Oslo" };

/** "HH:mm" in the given zone. */
const hm = (d: Date, tz: string) => DateTime.fromJSDate(d, { zone: tz }).toFormat("HH:mm");
const minutesBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 60_000;

function withSettings(patch: Partial<CalcSettings>): CalcSettings {
  return { ...DEFAULT_CALC_SETTINGS, ...patch };
}

/** Every schedule must satisfy these, wherever and whenever it is. */
function expectWellFormed(s: DaySchedule) {
  const { fajr, sunrise, dhuhr, asr, maghrib, isha } = s.times;
  const seq = [fajr, sunrise, dhuhr, asr, maghrib, isha, s.windows.isha.end].map((d) => d.getTime());
  for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1]);
  for (const w of Object.values(s.windows)) expect(w.end.getTime()).toBeGreaterThanOrEqual(w.start.getTime());
  // Windows follow each other without overlapping.
  const order = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
  for (let i = 1; i < order.length; i++) {
    expect(s.windows[order[i]].start.getTime()).toBeGreaterThanOrEqual(s.windows[order[i - 1]].end.getTime());
  }
  // Dhuhr is on the requested local date.
  expect(localDateOf(dhuhr, s.tz)).toBe(s.date);
}

describe("Dhaka, 1 Dec 2026 (Karachi, Hanafi — the defaults)", () => {
  const s = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);
  const tz = DHAKA.tz;

  // Golden values from adhan-js 4.4.6. They're plausible for Dhaka in early December, but they have
  // not been checked line by line against the Islamic Foundation timetable; the per-prayer
  // adjustments are there to close any gap.
  it("matches the golden reference times", () => {
    expect({
      fajr: hm(s.times.fajr, tz),
      sunrise: hm(s.times.sunrise, tz),
      dhuhr: hm(s.times.dhuhr, tz),
      asr: hm(s.times.asr, tz),
      maghrib: hm(s.times.maghrib, tz),
      isha: hm(s.times.isha, tz),
    }).toEqual({
      fajr: "05:04",
      sunrise: "06:24",
      dhuhr: "11:48",
      asr: "15:35",
      maghrib: "17:11",
      isha: "18:30",
    });
  });

  it("is well formed", () => expectWellFormed(s));

  it("builds each prayer's window", () => {
    expect(s.windows.fajr).toMatchObject({ start: s.times.fajr, end: s.times.sunrise });
    expect(s.windows.dhuhr).toMatchObject({ start: s.times.dhuhr, end: s.times.asr });
    expect(s.windows.maghrib).toMatchObject({ start: s.times.maghrib, end: s.times.isha });
  });

  it("ends Asr where the sunset forbidden band starts (15 min before Maghrib)", () => {
    expect(s.windows.asr.start).toEqual(s.times.asr);
    expect(minutesBetween(s.windows.asr.end, s.times.maghrib)).toBe(15);
    expect(hm(s.windows.asr.end, tz)).toBe("16:56");
  });

  it("runs Isha until the next day's Fajr", () => {
    const next = getDaySchedule("2026-12-02", DHAKA, DEFAULT_CALC_SETTINGS);
    expect(s.windows.isha.start).toEqual(s.times.isha);
    expect(s.windows.isha.end).toEqual(next.times.fajr);
  });

  it("has the three forbidden bands with default lengths", () => {
    expect(s.forbidden.map((b) => b.kind)).toEqual(["sunrise", "zawal", "sunset"]);
    const [sunrise, zawal, sunset] = s.forbidden;
    expect(sunrise.start).toEqual(s.times.sunrise);
    expect(minutesBetween(sunrise.start, sunrise.end)).toBe(15);
    expect(zawal.end).toEqual(s.times.dhuhr);
    expect(minutesBetween(zawal.start, zawal.end)).toBe(10);
    expect(sunset.end).toEqual(s.times.maghrib);
    expect(minutesBetween(sunset.start, sunset.end)).toBe(15);
  });

  it("splits the night (Maghrib → next sunrise) into three equal thirds", () => {
    const next = getDaySchedule("2026-12-02", DHAKA, DEFAULT_CALC_SETTINGS);
    expect(s.night.start).toEqual(s.times.maghrib);
    expect(s.night.end).toEqual(next.times.sunrise);
    const [t1, t2, t3] = s.night.thirdEnds;
    expect(t3).toEqual(next.times.sunrise);
    const len = minutesBetween(s.night.start, s.night.end);
    expect(Math.abs(minutesBetween(s.night.start, t1) - len / 3)).toBeLessThanOrEqual(1);
    expect(Math.abs(minutesBetween(s.night.start, t2) - (2 * len) / 3)).toBeLessThanOrEqual(1);
    expect([hm(t1, tz), hm(t2, tz), hm(t3, tz)]).toEqual(["21:35", "02:00", "06:24"]);
  });

  it("shows Tahajjud from the start of the last third until Fajr", () => {
    const next = getDaySchedule("2026-12-02", DHAKA, DEFAULT_CALC_SETTINGS);
    expect(s.tahajjud).toEqual({ start: s.night.thirdEnds[1], end: next.times.fajr });
  });

  it("knows 1 Dec 2026 is not a Friday but 4 Dec is", () => {
    expect(s.isFriday).toBe(false);
    expect(getDaySchedule("2026-12-04", DHAKA, DEFAULT_CALC_SETTINGS).isFriday).toBe(true);
  });
});

describe("times change from day to day", () => {
  const tz = DHAKA.tz;
  const day = (date: string) => getDaySchedule(date, DHAKA, DEFAULT_CALC_SETTINGS);

  it("recalculates every day (1 Dec vs 2 Dec differ, by only a minute or two)", () => {
    const a = day("2026-12-01");
    const b = day("2026-12-02");
    const changed = Object.keys(a.times).filter(
      (k) => a.times[k as keyof typeof a.times].getTime() - 86_400_000 !== b.times[k as keyof typeof b.times].getTime(),
    );
    expect(changed.length).toBeGreaterThan(0);
    for (const k of Object.keys(a.times) as (keyof typeof a.times)[]) {
      const drift = Math.abs(minutesBetween(a.times[k], b.times[k]) - 24 * 60);
      expect(drift).toBeLessThanOrEqual(3);
    }
  });

  it("follows the seasons (Dhaka summer vs winter)", () => {
    const winter = day("2026-12-21");
    const summer = day("2026-06-21");
    // Long summer days: earlier Fajr, later Maghrib.
    expect(hm(summer.times.fajr, tz) < hm(winter.times.fajr, tz)).toBe(true);
    expect(hm(summer.times.maghrib, tz) > hm(winter.times.maghrib, tz)).toBe(true);
    // And so a shorter night.
    expect(minutesBetween(summer.night.start, summer.night.end)).toBeLessThan(
      minutesBetween(winter.night.start, winter.night.end),
    );
  });
});

describe("settings", () => {
  const base = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);

  it("applies per-prayer minute adjustments", () => {
    const s = getDaySchedule(
      "2026-12-01",
      DHAKA,
      withSettings({ adjustments: { fajr: 2, sunrise: -1, dhuhr: 3, asr: 0, maghrib: 2, isha: -2 } }),
    );
    expect(minutesBetween(base.times.fajr, s.times.fajr)).toBe(2);
    expect(minutesBetween(base.times.sunrise, s.times.sunrise)).toBe(-1);
    expect(minutesBetween(base.times.dhuhr, s.times.dhuhr)).toBe(3);
    expect(minutesBetween(base.times.asr, s.times.asr)).toBe(0);
    expect(minutesBetween(base.times.maghrib, s.times.maghrib)).toBe(2);
    expect(minutesBetween(base.times.isha, s.times.isha)).toBe(-2);
    // The adjusted next-day Fajr is where Isha ends.
    expect(minutesBetween(base.windows.isha.end, s.windows.isha.end)).toBe(2);
  });

  it("gives an earlier Asr for Shafi than Hanafi", () => {
    const s = getDaySchedule("2026-12-01", DHAKA, withSettings({ madhab: "shafi" }));
    expect(s.times.asr.getTime()).toBeLessThan(base.times.asr.getTime());
  });

  it("supports a different calculation method", () => {
    const s = getDaySchedule("2026-12-01", DHAKA, withSettings({ method: "MuslimWorldLeague" }));
    expectWellFormed(s);
    expect(s.times.isha.getTime()).not.toBe(base.times.isha.getTime());
  });

  it("uses custom forbidden band lengths", () => {
    const s = getDaySchedule(
      "2026-12-01",
      DHAKA,
      withSettings({ forbiddenMinutes: { sunrise: 20, zawal: 5, sunset: 25 } }),
    );
    expect(s.forbidden.map((b) => minutesBetween(b.start, b.end))).toEqual([20, 5, 25]);
    expect(minutesBetween(s.windows.asr.end, s.times.maghrib)).toBe(25);
  });

  it("leaves out bands set to 0, and then Asr runs to Maghrib", () => {
    const s = getDaySchedule(
      "2026-12-01",
      DHAKA,
      withSettings({ forbiddenMinutes: { sunrise: 0, zawal: 10, sunset: 0 } }),
    );
    expect(s.forbidden.map((b) => b.kind)).toEqual(["zawal"]);
    expect(s.windows.asr.end).toEqual(s.times.maghrib);
  });
});

describe("time zones and daylight saving", () => {
  it("handles the London clocks going forward (29 Mar 2026)", () => {
    const before = getDaySchedule("2026-03-28", LONDON, DEFAULT_CALC_SETTINGS);
    const after = getDaySchedule("2026-03-29", LONDON, DEFAULT_CALC_SETTINGS);
    expectWellFormed(before);
    expectWellFormed(after);
    // Solar noon stays put; the clock reading jumps an hour.
    expect(hm(before.times.dhuhr, LONDON.tz).startsWith("12:")).toBe(true);
    expect(hm(after.times.dhuhr, LONDON.tz).startsWith("13:")).toBe(true);
    // The night that spans the change still ends at the next sunrise, and Isha at the next Fajr.
    expect(before.night.end).toEqual(after.times.sunrise);
    expect(before.windows.isha.end).toEqual(after.times.fajr);
  });

  it("handles the London clocks going back (25 Oct 2026)", () => {
    const before = getDaySchedule("2026-10-24", LONDON, DEFAULT_CALC_SETTINGS);
    const after = getDaySchedule("2026-10-25", LONDON, DEFAULT_CALC_SETTINGS);
    expectWellFormed(before);
    expectWellFormed(after);
    expect(hm(before.times.dhuhr, LONDON.tz).startsWith("12:")).toBe(true);
    expect(hm(after.times.dhuhr, LONDON.tz).startsWith("11:")).toBe(true);
    expect(before.windows.isha.end).toEqual(after.times.fajr);
  });

  it.each([AUCKLAND, KIRITIMATI])("puts every time on the right local date near the date line ($name)", (loc) => {
    const s = getDaySchedule("2026-12-01", loc, DEFAULT_CALC_SETTINGS);
    expectWellFormed(s);
    for (const t of Object.values(s.times)) expect(localDateOf(t, loc.tz)).toBe("2026-12-01");
    expect(localDateOf(s.windows.isha.end, loc.tz)).toBe("2026-12-02");
  });

  it("shows times in the location's zone, not the PC's (Dhaka computed while 'travelling' in London)", () => {
    // Same coordinates, different display zone → same instants, different local readings.
    const inDhaka = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);
    expect(hm(inDhaka.times.dhuhr, "Asia/Dhaka")).toBe("11:48");
    expect(hm(inDhaka.times.dhuhr, "Europe/London")).toBe("05:48");
  });

  describe("does not depend on the PC's own time zone", () => {
    const proc = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;
    const original = proc.env.TZ;
    afterEach(() => {
      if (original === undefined) delete proc.env.TZ;
      else proc.env.TZ = original;
    });

    it.each(["Asia/Dhaka", "America/Los_Angeles", "Pacific/Kiritimati", "Pacific/Pago_Pago"])(
      "gives identical results with the PC set to %s",
      (hostTz) => {
        const reference = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);
        proc.env.TZ = hostTz;
        // Make sure the host zone really changed, so this test isn't vacuous.
        const offset = new Date(Date.UTC(2026, 11, 1, 12)).getTimezoneOffset();
        const expectedOffset = -DateTime.fromISO("2026-12-01T12:00:00Z", { zone: hostTz }).offset;
        expect(offset).toBe(expectedOffset);
        const s = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);
        expect(JSON.stringify(s)).toBe(JSON.stringify(reference));
      },
    );
  });
});

describe("high latitudes", () => {
  it("still produces an ordered schedule in a London summer, where the sun never gets 18° below the horizon", () => {
    expectWellFormed(getDaySchedule("2026-06-21", LONDON, DEFAULT_CALC_SETTINGS));
  });

  it("keeps a Maghrib/Isha that falls after local midnight with the day it belongs to (Tromsø, 21 Jun)", () => {
    const s = getDaySchedule("2026-06-21", TROMSO, DEFAULT_CALC_SETTINGS);
    expectWellFormed(s);
    expect(localDateOf(s.times.isha, TROMSO.tz)).toBe("2026-06-22");
    expect(s.windows.maghrib.start).toEqual(s.times.maghrib);
  });

  it("refuses to show out-of-order times during polar night (Tromsø, 15 Dec)", () => {
    expect(() => getDaySchedule("2026-12-15", TROMSO, DEFAULT_CALC_SETTINGS)).toThrowError(ScheduleError);
  });
});

describe("input validation", () => {
  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return (e as ScheduleError).code;
    }
    return "no error";
  };

  it.each(["2026-13-01", "2026-02-30", "1/12/2026", ""])("rejects the date %j", (date) => {
    expect(code(() => getDaySchedule(date, DHAKA, DEFAULT_CALC_SETTINGS))).toBe("invalid-date");
  });

  it("rejects impossible coordinates", () => {
    expect(code(() => getDaySchedule("2026-12-01", { ...DHAKA, lat: 95 }, DEFAULT_CALC_SETTINGS))).toBe("invalid-location");
    expect(code(() => getDaySchedule("2026-12-01", { ...DHAKA, lng: Number.NaN }, DEFAULT_CALC_SETTINGS))).toBe("invalid-location");
  });

  it("rejects an unknown time zone", () => {
    expect(code(() => getDaySchedule("2026-12-01", { ...DHAKA, tz: "Asia/Nowhere" }, DEFAULT_CALC_SETTINGS))).toBe("invalid-timezone");
  });
});
