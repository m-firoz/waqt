import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  ReminderClock,
  getSchedulesAround,
  prayerKey,
} from "./index";
import { DHAKA, at } from "./testUtils";

// Dhaka, 1 Dec 2026: Asr opens 15:35 (start tone), Asr end tone 16:36, Maghrib opens 17:11.

function checker(clock = new ReminderClock()) {
  return (time: string, prayed: [string, string][] = [], date = "2026-12-01") => {
    const now = at(date, time);
    return clock
      .check({
        now,
        schedules: getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS),
        settings: DEFAULT_REMINDER_SETTINGS,
        prayed: new Set(prayed.map(([d, p]) => prayerKey(d, p as "asr"))),
      })
      .map((e) => `${e.prayer} ${e.kind} ${e.sound}`);
  };
}

describe("ReminderClock", () => {
  it("plays nothing on the first check after starting, even right at a prayer time", () => {
    const check = checker();
    expect(check("15:35:02")).toEqual([]);
  });

  it("plays a sound when a check crosses its moment, once", () => {
    const check = checker();
    check("15:34:55");
    expect(check("15:35:00")).toEqual(["asr window-open notification"]);
    expect(check("15:35:05")).toEqual([]);
  });

  it("is silent while locked, and never replays what came due during the lock", () => {
    const clock = new ReminderClock();
    const check = checker(clock);
    check("15:30");
    clock.setSession({ locked: true, asleep: false });
    expect(check("15:35:05")).toEqual([]);
    clock.setSession({ locked: false, asleep: false });
    expect(check("15:36")).toEqual([]); // first check after unlock: silent
    expect(check("15:36:05")).toEqual([]);
  });

  it("after unlocking, sounds again for later moments", () => {
    const clock = new ReminderClock();
    const check = checker(clock);
    check("15:30");
    clock.setSession({ locked: true, asleep: false });
    clock.setSession({ locked: false, asleep: false });
    check("16:30");
    expect(check("16:36:01")).toEqual(["asr closing end"]);
  });

  it("is silent across sleep and wake, even when the wake is only seconds after a prayer time", () => {
    const clock = new ReminderClock();
    const check = checker(clock);
    check("15:34");
    clock.setSession({ locked: false, asleep: true });
    clock.setSession({ locked: false, asleep: false });
    expect(check("15:35:10")).toEqual([]);
  });

  it("stays quiet if locked and asleep, until both end", () => {
    const clock = new ReminderClock();
    clock.setSession({ locked: true, asleep: true });
    clock.setSession({ locked: true, asleep: false });
    expect(clock.quiet).toBe(true);
    clock.setSession({ locked: false, asleep: false });
    expect(clock.quiet).toBe(false);
  });

  it("a repeated report of the same state doesn't skip a sound", () => {
    const clock = new ReminderClock();
    const check = checker(clock);
    check("15:34:58");
    clock.setSession({ locked: false, asleep: false }); // e.g. a second "resumed" message
    expect(check("15:35:03")).toEqual(["asr window-open notification"]);
  });

  it("skips a prayer that's already ticked", () => {
    const check = checker();
    check("16:35");
    expect(check("16:36:05", [["2026-12-01", "asr"]])).toEqual([]);
  });

  it("ignores a late, out-of-order check, so nothing plays twice", () => {
    const check = checker();
    check("15:34:58");
    expect(check("15:35:03")).toEqual(["asr window-open notification"]);
    expect(check("15:34:59")).toEqual([]);
    expect(check("15:35:08")).toEqual([]);
  });

  it("after the clock is set back, counts from the new time", () => {
    const check = checker();
    check("17:00");
    expect(check("15:34:58")).toEqual([]); // clock moved back ~1.5 h
    expect(check("15:35:03")).toEqual(["asr window-open notification"]);
  });

  it("drops a moment that's more than 2 minutes old (a long gap between checks)", () => {
    const check = checker();
    check("15:30");
    expect(check("15:38")).toEqual([]);
  });
});
