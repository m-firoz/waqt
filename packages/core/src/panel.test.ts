import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  getLogPage,
  getSunPath,
  getSchedulesAround,
  getTodayRows,
  prayerKey,
  type PanelRow,
} from "./index";
import { DHAKA, at, local } from "./testUtils";

function rows(date: string, time: string, prayed: [string, string][] = []) {
  const now = at(date, time);
  return getTodayRows({
    now,
    schedules: getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS),
    settings: DEFAULT_REMINDER_SETTINGS,
    prayed: new Set(prayed.map(([d, p]) => prayerKey(d, p as "fajr"))),
  });
}

const describeRow = (r: PanelRow) =>
  `${local(r.start).slice(11)} ${r.type === "prayer" ? r.name : r.type === "forbidden" ? `forbidden:${r.kind}` : "tahajjud"} ${r.state}`;

describe("getTodayRows (Dhaka, 1 Dec 2026)", () => {
  it("lists the day in time order with bands and Tahajjud, marking current and next", () => {
    const { date, rows: r } = rows("2026-12-01", "15:40");
    expect(date).toBe("2026-12-01");
    expect(r.map(describeRow)).toEqual([
      "05:04 Fajr past",
      "06:24 forbidden:sunrise past",
      "11:38 forbidden:zawal past",
      "11:48 Dhuhr past",
      "15:35 Asr current",
      "16:56 forbidden:sunset later",
      "17:11 Maghrib next",
      "18:30 Isha later",
      "02:00 tahajjud later",
    ]);
  });

  it("shows Isha's thirds and allows ticking only opened prayers", () => {
    const r = rows("2026-12-01", "15:40").rows.filter((x) => x.type === "prayer");
    const isha = r.find((x) => x.type === "prayer" && x.prayer === "isha");
    expect(isha?.type === "prayer" && isha.thirdEnds?.map((d) => local(d).slice(11))).toEqual(["21:35", "02:00"]);
    expect(r.map((x) => x.type === "prayer" && x.canTick)).toEqual([true, true, true, false, false]);
  });

  it("before Fajr, shows last night's Isha (still open) and Tahajjud first", () => {
    const r = rows("2026-12-02", "03:00").rows;
    expect(r.slice(0, 3).map(describeRow)).toEqual(["18:30 Isha current", "02:00 tahajjud current", "05:05 Fajr next"]);
    expect(r[0]).toMatchObject({ type: "prayer", prayerDate: "2026-12-01", fromYesterday: true, canTick: true });
  });

  it("marks ticked prayers", () => {
    const r = rows("2026-12-01", "15:40", [["2026-12-01", "asr"]]).rows;
    expect(r.find((x) => x.type === "prayer" && x.prayer === "asr")).toMatchObject({ prayed: true });
  });

  it("calls Dhuhr Jumu'ah on Fridays", () => {
    expect(rows("2026-12-04", "09:00").rows.map(describeRow)).toContain("11:49 Jumu'ah next");
  });
});

describe("getLogPage", () => {
  const page = (now: Date, prayed: string[] = []) =>
    getLogPage({
      endDate: "2026-12-01",
      now,
      location: DHAKA,
      calc: DEFAULT_CALC_SETTINGS,
      prayed: new Set(prayed),
    });

  it("lists 7 days, newest first, with weekdays", () => {
    const p = page(at("2026-12-01", "15:40"));
    expect(p.map((d) => `${d.date}:${d.weekday}`)).toEqual([
      "2026-12-01:2",
      "2026-11-30:1",
      "2026-11-29:7",
      "2026-11-28:6",
      "2026-11-27:5",
      "2026-11-26:4",
      "2026-11-25:3",
    ]);
  });

  it("lets every past prayer be ticked, but not ones that haven't started", () => {
    const p = page(at("2026-12-01", "15:40"));
    expect(p[0].cells.map((c) => c.canTick)).toEqual([true, true, true, false, false]);
    expect(p[6].cells.every((c) => c.canTick)).toBe(true);
  });

  it("shows ticks and leaves the rest blank", () => {
    const p = page(at("2026-12-01", "15:40"), [prayerKey("2026-11-30", "fajr")]);
    expect(p[1].cells.map((c) => c.prayed)).toEqual([true, false, false, false, false]);
  });
});

describe("getSunPath (Dhaka, 1 Dec 2026)", () => {
  const path = (date: string, time: string) => {
    const now = at(date, time);
    return getSunPath({ now, schedules: getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS), settings: DEFAULT_REMINDER_SETTINGS })!;
  };

  it("by day puts the prayers left to right, Fajr below the horizon, Dhuhr near the top, Maghrib on the horizon", () => {
    const p = path("2026-12-01", "12:00");
    expect(p.view).toBe("day");
    const xs = p.marks.map((m) => m.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    const by = Object.fromEntries(p.marks.map((m) => [m.key, m.y]));
    expect(by.fajr).toBeLessThan(0);
    expect(by.dhuhr).toBeGreaterThan(0.95);
    expect(by.asr).toBeGreaterThan(0);
    expect(Math.abs(by.maghrib)).toBeLessThan(0.01);
    expect(by.isha).toBeLessThan(0);
  });

  it("shows the sun by day and the moon after sunset, with the sky's phase", () => {
    expect(path("2026-12-01", "12:00")).toMatchObject({ phase: "day", now: { body: "sun" } });
    expect(path("2026-12-01", "05:30")).toMatchObject({ view: "day", phase: "dawn", now: { body: "moon" } });
    expect(path("2026-12-01", "16:45")).toMatchObject({ phase: "dusk", now: { body: "sun" } });
    expect(path("2026-12-01", "17:30")).toMatchObject({ phase: "dusk", now: { body: "moon" } });
  });

  it("marks current and next prayers", () => {
    const states = path("2026-12-01", "15:40").marks.map((m) => `${m.key}:${m.state}`);
    expect(states).toEqual(["fajr:past", "dhuhr:past", "asr:current", "maghrib:next", "isha:later"]);
  });

  it("after Isha starts, switches to the night: Isha, 1st third, Tahajjud and Fajr on the moon's arc", () => {
    const p = path("2026-12-01", "21:00");
    expect(p).toMatchObject({ view: "night", phase: "night", now: { body: "moon" } });
    expect(p.marks.map((m) => `${m.key}:${m.state}`)).toEqual(["isha:current", "third1:next", "tahajjud:later", "fajr:later"]);
    expect(local(p.marks[2].at)).toBe("2026-12-02 02:00");
    expect(p.band!.from).toBeCloseTo(p.marks[2].x, 5);
    expect(p.band!.to).toBeCloseTo(p.marks[3].x, 5);
  });

  it("before Fajr, shows last night (the moon in the Tahajjud third)", () => {
    const p = path("2026-12-02", "03:00");
    expect(p.view).toBe("night");
    expect(p.marks.map((m) => `${m.key}:${m.state}`)).toEqual(["isha:past", "third1:past", "tahajjud:current", "fajr:next"]);
    expect(p.now.x).toBeGreaterThan(p.band!.from);
  });

  it("draws a continuous arc", () => {
    for (const p of [path("2026-12-01", "12:00"), path("2026-12-01", "21:00")]) {
      for (let x = 0; x <= 1; x += 0.01) expect(Math.abs(p.heightAt(x) - p.heightAt(x + 0.001))).toBeLessThan(0.02);
    }
  });
});
