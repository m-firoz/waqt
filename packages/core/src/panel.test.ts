import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  getLogPage,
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
