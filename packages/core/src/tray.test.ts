import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  TRAY_TOOLTIP_MAX,
  getPillState,
  getSchedulesAround,
  hijriAt,
  prayerKey,
  ringRemaining,
  trayIconText,
  trayTooltip,
} from "./index";
import { DHAKA, at, local } from "./testUtils";

function stateAt(date: string, time: string, prayed: string[] = []) {
  const now = at(date, time);
  const schedules = getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS);
  const pill = getPillState({ now, schedules, settings: DEFAULT_REMINDER_SETTINGS, prayed: new Set(prayed), ramadan: false });
  return { now, schedules, pill };
}

describe("trayIconText", () => {
  it.each([
    [42 * 60_000, "42"],
    [42 * 60_000 + 1, "43"],
    [99 * 60_000, "99"],
    [100 * 60_000, "1h"],
    [179 * 60_000, "2h"],
    [10 * 3600_000 + 5 * 60_000, "10h"],
    [0, "0"],
    [-5000, "0"],
    [undefined, ""],
  ])("%s ms → %j", (ms, text) => {
    expect(trayIconText(ms)).toBe(text);
  });
});

describe("countdownFrom (where the ring starts)", () => {
  it("starts an open prayer's countdown at the window's start", () => {
    const { pill, schedules } = stateAt("2026-12-01", "15:40");
    expect(pill.countdownFrom).toEqual(schedules[1].windows.asr.start);
  });

  it("starts the 2nd-third countdown at the end of the 1st third", () => {
    const { pill } = stateAt("2026-12-01", "22:00");
    expect(local(pill.countdownFrom!)).toBe("2026-12-01 21:35");
  });

  it("starts a forbidden band's countdown at the band's start", () => {
    const { pill } = stateAt("2026-12-01", "17:00");
    expect(local(pill.countdownFrom!)).toBe("2026-12-01 16:56");
  });

  it("starts a neutral countdown at the last thing that ended", () => {
    // 06:45: the sunrise band ended at 06:39.
    const { pill } = stateAt("2026-12-01", "06:45");
    expect(pill.mode).toBe("neutral");
    expect(local(pill.countdownFrom!)).toBe("2026-12-01 06:39");
  });

  it("after ticking a prayer early, counts from that prayer's start", () => {
    const { pill } = stateAt("2026-12-01", "15:40", [prayerKey("2026-12-01", "asr")]);
    expect(pill.mode).toBe("neutral");
    expect(local(pill.countdownFrom!)).toBe("2026-12-01 15:35");
  });
});

describe("ringRemaining", () => {
  it("is the fraction of the countdown left", () => {
    // Asr 15:35 → 16:56 is 81 min; at 15:40, 76 min are left.
    const { pill, now } = stateAt("2026-12-01", "15:40");
    expect(ringRemaining(pill, now)).toBeCloseTo(76 / 81, 5);
  });

  it("stays between 0 and 1", () => {
    const { pill } = stateAt("2026-12-01", "15:40");
    expect(ringRemaining(pill, at("2026-12-01", "12:00"))).toBe(1);
    expect(ringRemaining(pill, at("2026-12-01", "18:00"))).toBe(0);
  });
});

describe("trayTooltip", () => {
  it("shows the pill text, the Hijri date and the location", () => {
    const { pill, now, schedules } = stateAt("2026-12-01", "15:40");
    expect(trayTooltip(pill, hijriAt(now, schedules, 0), "Dhaka")).toBe(
      "Waqt\nAsr · 1:16\n21 Jumada al-Akhirah 1448\nDhaka",
    );
  });

  it("adds the moon-sighting hint on the 29th", () => {
    const now = at("2026-02-17", "09:00");
    const schedules = getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS);
    const pill = getPillState({ now, schedules, settings: DEFAULT_REMINDER_SETTINGS, prayed: new Set(), ramadan: false });
    expect(trayTooltip(pill, hijriAt(now, schedules, 0), "Dhaka")).toContain("Moon sighting tonight — check the date tomorrow");
  });

  it("never exceeds Windows' 127-character limit, keeping the most important lines", () => {
    const { pill, now, schedules } = stateAt("2026-02-17", "09:00");
    const longPlace = "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch, Isle of Anglesey, Wales";
    const tip = trayTooltip(pill, hijriAt(now, schedules, 0), longPlace);
    expect(tip.length).toBeLessThanOrEqual(TRAY_TOOLTIP_MAX);
    const lines = tip.split("\n");
    expect(lines).toContain(pill.label);
    expect(tip).toContain("Shaban 1447");
    // The hint is the first thing dropped to make room.
    expect(tip).not.toContain("Moon sighting");
  });

  it("works before the Hijri date is known", () => {
    const { pill } = stateAt("2026-12-01", "15:40");
    expect(trayTooltip(pill, null, "Dhaka")).toBe("Waqt\nAsr · 1:16\nDhaka");
  });
});
