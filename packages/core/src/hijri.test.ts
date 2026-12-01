import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  getSchedulesAround,
  hijriAt,
  hijriFromGregorian,
  isHijriSupported,
  isRamadan,
} from "./index";
import { DHAKA, at } from "./testUtils";

const around = (d: Date) => getSchedulesAround(d, DHAKA, DEFAULT_CALC_SETTINGS);

describe("hijriFromGregorian (Umm al-Qura)", () => {
  it("is supported by this JavaScript engine", () => {
    expect(isHijriSupported()).toBe(true);
  });

  it.each([
    // Known Umm al-Qura dates.
    ["2026-02-18", "1 Ramadan 1447"],
    ["2026-03-19", "30 Ramadan 1447"],
    ["2026-03-20", "1 Shawwal 1447"],
    ["2026-05-26", "9 Dhu al-Hijjah 1447"],
    ["2026-12-01", "21 Jumada al-Akhirah 1448"],
    ["2027-02-08", "1 Ramadan 1448"],
  ])("%s is %s", (date, label) => {
    expect(hijriFromGregorian(date).label).toBe(label);
  });

  it("gives numeric day, month and year", () => {
    expect(hijriFromGregorian("2026-02-18")).toMatchObject({ day: 1, month: 9, year: 1447, monthName: "Ramadan" });
  });

  it("applies the day offset (Bangladesh is often a day behind)", () => {
    expect(hijriFromGregorian("2026-02-18", -1).label).toBe("29 Shaban 1447");
    expect(hijriFromGregorian("2026-02-19", -1).label).toBe("1 Ramadan 1447");
    expect(hijriFromGregorian("2026-12-01", 2).label).toBe("23 Jumada al-Akhirah 1448");
  });

  it("crosses years with an offset", () => {
    // 1 Muharram 1448 per Umm al-Qura is 16 Jun 2026.
    expect(hijriFromGregorian("2026-06-16").label).toBe("1 Muharram 1448");
    expect(hijriFromGregorian("2026-06-16", -1).year).toBe(1447);
  });
});

describe("hijriAt (the date right now)", () => {
  it("moves to the next Hijri day at Maghrib", () => {
    // Maghrib in Dhaka on 1 Dec 2026 is 17:11.
    expect(hijriAt(at("2026-12-01", "17:10"), around(at("2026-12-01", "17:10")), 0).date.label).toBe("21 Jumada al-Akhirah 1448");
    expect(hijriAt(at("2026-12-01", "17:11"), around(at("2026-12-01", "17:11")), 0).date.label).toBe("22 Jumada al-Akhirah 1448");
    // After midnight it's still the 22nd.
    expect(hijriAt(at("2026-12-02", "03:00"), around(at("2026-12-02", "03:00")), 0).date.label).toBe("22 Jumada al-Akhirah 1448");
  });

  it("applies the offset", () => {
    const now = at("2026-12-01", "12:00");
    expect(hijriAt(now, around(now), -1).date.label).toBe("20 Jumada al-Akhirah 1448");
  });

  it("shows the moon-sighting hint all through the 29th, including its evening", () => {
    // 29 Shaban 1447 = 17 Feb 2026 (Umm al-Qura).
    const morning = at("2026-02-17", "09:00");
    const evening = at("2026-02-17", "20:00");
    expect(hijriAt(morning, around(morning), 0)).toMatchObject({ moonSightingHint: true, date: { day: 29, month: 8 } });
    // After Maghrib the date has moved to 1 Ramadan, and the hint is still shown that night.
    expect(hijriAt(evening, around(evening), 0)).toMatchObject({ moonSightingHint: true, date: { day: 1, month: 9 } });
    // Not on the 28th, nor the day after the 29th.
    const before = at("2026-02-16", "09:00");
    const after = at("2026-02-18", "09:00");
    expect(hijriAt(before, around(before), 0).moonSightingHint).toBe(false);
    expect(hijriAt(after, around(after), 0).moonSightingHint).toBe(false);
  });
});

describe("isRamadan", () => {
  const ramadanDay = hijriFromGregorian("2026-02-18");
  const otherDay = hijriFromGregorian("2026-12-01");

  it("follows the Hijri month in auto mode", () => {
    expect(isRamadan(ramadanDay, "auto")).toBe(true);
    expect(isRamadan(otherDay, "auto")).toBe(false);
  });

  it("lets the manual override win either way", () => {
    expect(isRamadan(otherDay, "on")).toBe(true);
    expect(isRamadan(ramadanDay, "off")).toBe(false);
  });

  it("starts on the evening before the first fast, so the suhoor countdown shows that night", () => {
    // 17 Feb 2026 after Maghrib is already 1 Ramadan (Umm al-Qura).
    const evening = at("2026-02-17", "20:00");
    expect(isRamadan(hijriAt(evening, around(evening), 0).date, "auto")).toBe(true);
    const afternoon = at("2026-02-17", "15:00");
    expect(isRamadan(hijriAt(afternoon, around(afternoon), 0).date, "auto")).toBe(false);
  });

  it("ends at Maghrib on the last day, when Shawwal begins", () => {
    // 19 Mar 2026 is 30 Ramadan; after its Maghrib it's 1 Shawwal.
    const lastIftar = at("2026-03-19", "20:00");
    expect(isRamadan(hijriAt(lastIftar, around(lastIftar), 0).date, "auto")).toBe(false);
  });
});
