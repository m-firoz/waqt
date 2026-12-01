import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  formatClock,
  formatCountdown,
  getPillState,
  getSchedulesAround,
  nextPillChange,
  prayerKey,
  type PillInput,
  type Prayer,
  type ReminderSettings,
} from "./index";
import { DHAKA, at, local } from "./testUtils";

function pill(date: string, time: string, extra: Partial<PillInput> & { prayedKeys?: [string, Prayer][] } = {}) {
  const now = at(date, time);
  const { prayedKeys = [], ...rest } = extra;
  return getPillState({
    now,
    schedules: getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS),
    settings: DEFAULT_REMINDER_SETTINGS,
    prayed: new Set(prayedKeys.map(([d, p]) => prayerKey(d, p))),
    ramadan: false,
    ...rest,
  });
}

describe("pill through a Dhaka day (1 Dec 2026)", () => {
  it.each([
    // time,      mode,        label
    ["05:30", "open", "Fajr · 0:54"],
    ["06:10", "closing", "Fajr ends in 14m"],
    ["06:30", "forbidden", "Don't pray now — sunrise"],
    ["06:45", "neutral", "Dhuhr in 5:03"],
    ["11:40", "forbidden", "Don't pray now — zawal"],
    ["12:00", "open", "Dhuhr · 3:35"],
    ["15:40", "open", "Asr · 1:16"],
    ["16:40", "closing", "Asr ends in 16m"],
    ["17:00", "forbidden", "Don't pray now — sunset"],
    ["17:30", "open", "Maghrib · 1:00"],
    ["18:15", "closing", "Maghrib ends in 15m"],
    ["19:00", "open", "Isha · 2:35"],
    ["21:20", "closing", "Isha · 1st third ends in 15m"],
    ["22:00", "open", "Isha · 2nd third · 4:00"],
  ])("at %s shows %s: %s", (time, mode, label) => {
    const p = pill("2026-12-01", time);
    expect(p.mode).toBe(mode);
    expect(p.label).toBe(label);
  });

  it("after midnight still counts the previous day's Isha thirds", () => {
    const p = pill("2026-12-02", "01:45");
    expect(p).toMatchObject({ mode: "closing", label: "Isha · 2nd third ends in 15m", prayer: "isha", prayerDate: "2026-12-01" });
  });

  it("in the last third, an unticked Isha counts down to Fajr", () => {
    expect(pill("2026-12-02", "03:00")).toMatchObject({ mode: "open", label: "Isha · Fajr in 2:05", canTick: true });
  });

  it("in the last third, a ticked Isha shows Tahajjud", () => {
    const p = pill("2026-12-02", "03:00", { prayedKeys: [["2026-12-01", "isha"]] });
    expect(p).toMatchObject({ mode: "tahajjud", label: "Tahajjud · best time · Fajr in 2:05", canTick: false });
  });

  it("after Isha is ticked (before the last third), counts down to tomorrow's Fajr", () => {
    const p = pill("2026-12-01", "22:00", { prayedKeys: [["2026-12-01", "isha"]] });
    expect(p).toMatchObject({ mode: "neutral", label: "Fajr in 7:05", prayer: "fajr", prayerDate: "2026-12-02" });
  });

  it("after Asr is ticked, moves on to Maghrib", () => {
    const p = pill("2026-12-01", "16:40", { prayedKeys: [["2026-12-01", "asr"]] });
    expect(p).toMatchObject({ mode: "neutral", label: "Maghrib in 0:31" });
  });

  it("the sunset band still shows after Asr is ticked", () => {
    expect(pill("2026-12-01", "17:00", { prayedKeys: [["2026-12-01", "asr"]] }).mode).toBe("forbidden");
  });

  it("offers ✓ prayed only for an open, unticked prayer", () => {
    expect(pill("2026-12-01", "15:40").canTick).toBe(true);
    expect(pill("2026-12-01", "15:40", { prayedKeys: [["2026-12-01", "asr"]] }).canTick).toBe(false);
    expect(pill("2026-12-01", "06:45").canTick).toBe(false);
  });

  it("reports which prayer and date it is about", () => {
    expect(pill("2026-12-01", "15:40")).toMatchObject({ prayer: "asr", prayerDate: "2026-12-01" });
  });
});

describe("Jumu'ah", () => {
  it("calls Dhuhr Jumu'ah on Fridays", () => {
    expect(pill("2026-12-04", "12:00").label).toMatch(/^Jumu'ah · \d:\d\d$/);
    expect(pill("2026-12-04", "08:00").label).toMatch(/^Jumu'ah in \d:\d\d$/);
  });

  it("keeps the name Dhuhr when Jumu'ah mode is off", () => {
    const off: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, jumuah: { ...DEFAULT_REMINDER_SETTINGS.jumuah, enabled: false } };
    expect(pill("2026-12-04", "12:00", { settings: off }).label).toMatch(/^Dhuhr · /);
  });
});

describe("Ramadan", () => {
  it("shows the iftar countdown once Asr is done", () => {
    const p = pill("2026-12-01", "16:40", { ramadan: true, prayedKeys: [["2026-12-01", "asr"]] });
    expect(p.label).toBe("Iftar · 0:31");
    expect(local(p.ramadan!.iftarAt!)).toBe("2026-12-01 17:11");
  });

  it("shows the suhoor countdown at night once Isha is done", () => {
    const p = pill("2026-12-01", "22:00", { ramadan: true, prayedKeys: [["2026-12-01", "isha"]] });
    expect(p.label).toBe("Suhoor ends · 7:05");
    expect(local(p.ramadan!.suhoorEndsAt!)).toBe("2026-12-02 05:05");
  });

  it("combines Tahajjud with the suhoor countdown in the last third", () => {
    const p = pill("2026-12-02", "03:00", { ramadan: true, prayedKeys: [["2026-12-01", "isha"]] });
    expect(p.label).toBe("Tahajjud · suhoor ends in 2:05");
  });

  it("still shows an open prayer first", () => {
    expect(pill("2026-12-01", "15:40", { ramadan: true }).label).toBe("Asr · 1:16");
  });

  it("has no Ramadan info when Ramadan mode is off", () => {
    expect(pill("2026-12-01", "15:40").ramadan).toBeUndefined();
  });
});

describe("very short windows", () => {
  it("is amber from the moment the window opens", () => {
    const longLead: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS, endWarningMinutes: 90 };
    expect(pill("2026-12-01", "17:15", { settings: longLead })).toMatchObject({ mode: "closing", label: "Maghrib ends in 75m" });
  });
});

describe("formatClock", () => {
  it("shows clock times in the location's zone, 24h or 12h", () => {
    const t = at("2026-12-01", "17:26");
    expect(formatClock(t, "Asia/Dhaka", "24h")).toBe("17:26");
    expect(formatClock(t, "Asia/Dhaka", "12h")).toBe("5:26 pm");
    expect(formatClock(at("2026-12-01", "00:05"), "Asia/Dhaka", "12h")).toBe("12:05 am");
    expect(formatClock(t, "Europe/London", "24h")).toBe("11:26");
  });
});

describe("formatting", () => {
  it("rounds countdowns up to the minute", () => {
    expect(formatCountdown(42 * 60_000 + 1)).toBe("0:43");
    expect(formatCountdown(60 * 60_000)).toBe("1:00");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-5)).toBe("0:00");
  });
});

describe("nextPillChange", () => {
  it("finds the next moment the pill changes mode", () => {
    const now = at("2026-12-01", "15:40");
    const next = nextPillChange(now, getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS), DEFAULT_REMINDER_SETTINGS);
    expect(local(next!)).toBe("2026-12-01 16:36");
  });
});
