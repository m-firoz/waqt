import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  getDaySchedule,
  getReminderActions,
  getReminderEvents,
  getSchedulesAround,
  prayerKey,
  type ReminderInput,
  type ReminderSettings,
} from "./index";
import { DHAKA, at, local } from "./testUtils";

const dec1 = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);

function settings(patch: Partial<ReminderSettings> = {}): ReminderSettings {
  return { ...DEFAULT_REMINDER_SETTINGS, ...patch };
}

/** Run one tick: what plays between `from` and `to` (Dhaka local times). */
function tick(
  fromDate: string,
  from: string,
  toDate: string,
  to: string,
  extra: Partial<ReminderInput> = {},
) {
  const now = at(toDate, to);
  return getReminderActions({
    now,
    lastCheckedAt: at(fromDate, from),
    schedules: getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS),
    settings: DEFAULT_REMINDER_SETTINGS,
    prayed: new Set(),
    isLocked: false,
    ...extra,
  });
}

describe("reminder events for Dhaka, 1 Dec 2026 (defaults)", () => {
  const events = getReminderEvents([dec1], DEFAULT_REMINDER_SETTINGS);
  const list = events.map((e) => `${local(e.at)} ${e.prayer} ${e.kind}${e.third ? e.third : ""} ${e.sound}`);

  it("has a start tone when each window opens and an end tone 20 min before each window ends", () => {
    expect(list).toEqual([
      "2026-12-01 05:04 fajr window-open notification",
      "2026-12-01 06:04 fajr closing end",
      "2026-12-01 11:48 dhuhr window-open notification",
      "2026-12-01 15:15 dhuhr closing end",
      "2026-12-01 15:35 asr window-open notification",
      // Asr ends where the sunset band starts (16:56), so its warning is at 16:36.
      "2026-12-01 16:36 asr closing end",
      "2026-12-01 17:11 maghrib window-open notification",
      "2026-12-01 18:10 maghrib closing end",
      "2026-12-01 18:30 isha window-open notification",
      // Isha: 20 min before the end of the 1st third (21:35) and of the 2nd third (02:00).
      "2026-12-01 21:15 isha closing1 end",
      "2026-12-02 01:40 isha closing2 end",
    ]);
  });

  it("has no warning for the end of the 3rd third or for Isha's end at Fajr", () => {
    const isha = events.filter((e) => e.prayer === "isha" && e.kind === "closing");
    expect(isha).toHaveLength(2);
  });

  it("uses the adhan as the start tone when chosen", () => {
    const e = getReminderEvents([dec1], settings({ startTone: "adhan" }));
    expect(e.filter((x) => x.kind === "window-open").every((x) => x.sound === "adhan")).toBe(true);
  });

  it("has no start tones when silent, but still has end tones", () => {
    const e = getReminderEvents([dec1], settings({ startTone: "silent" }));
    expect(e.some((x) => x.kind === "window-open")).toBe(false);
    expect(e.filter((x) => x.kind === "closing")).toHaveLength(6);
  });

  it("respects a different end-tone lead time", () => {
    const e = getReminderEvents([dec1], settings({ endWarningMinutes: 30 }));
    expect(local(e.find((x) => x.prayer === "asr" && x.kind === "closing")!.at)).toBe("2026-12-01 16:26");
  });
});

describe("very short windows", () => {
  it("skips the end tone when the window is shorter than the lead time (Maghrib is 79 min; lead 90)", () => {
    const e = getReminderEvents([dec1], settings({ endWarningMinutes: 90 }));
    const maghrib = e.filter((x) => x.prayer === "maghrib");
    expect(maghrib.map((x) => x.kind)).toEqual(["window-open"]);
  });

  it("skips an Isha third warning that would fall before Isha starts", () => {
    // Lead of 200 min: 21:35 − 200 min = 18:15, before Isha's 18:30 start.
    const e = getReminderEvents([dec1], settings({ endWarningMinutes: 200 }));
    const isha = e.filter((x) => x.prayer === "isha" && x.kind === "closing");
    expect(isha.map((x) => x.third)).toEqual([2]);
  });
});

describe("mosque mode and Jumu'ah", () => {
  it("adds a chime before each window opens", () => {
    const e = getReminderEvents(
      [dec1],
      settings({ mosqueMode: { ...DEFAULT_REMINDER_SETTINGS.mosqueMode, enabled: true } }),
    );
    const chimes = e.filter((x) => x.kind === "mosque-pre").map((x) => `${local(x.at)} ${x.prayer} ${x.sound}`);
    expect(chimes).toEqual([
      "2026-12-01 04:54 fajr chime",
      "2026-12-01 11:38 dhuhr chime",
      "2026-12-01 15:25 asr chime",
      "2026-12-01 17:01 maghrib chime",
      "2026-12-01 18:20 isha chime",
    ]);
  });

  it("times the chime from the jamaat when a jamaat offset is set", () => {
    const e = getReminderEvents(
      [dec1],
      settings({
        mosqueMode: {
          enabled: true,
          preReminderMinutes: 10,
          jamaatOffsets: { fajr: 0, dhuhr: 0, asr: 15, maghrib: 0, isha: 0 },
        },
      }),
    );
    // Asr 15:35 + 15 min jamaat = 15:50; chime 10 min before = 15:40.
    expect(local(e.find((x) => x.kind === "mosque-pre" && x.prayer === "asr")!.at)).toBe("2026-12-01 15:40");
  });

  it("adds a chime 30 min before Jumu'ah on Fridays only", () => {
    const fri = getDaySchedule("2026-12-04", DHAKA, DEFAULT_CALC_SETTINGS);
    const fridayChimes = getReminderEvents([fri], DEFAULT_REMINDER_SETTINGS).filter((x) => x.kind === "jumuah-early");
    expect(fridayChimes).toHaveLength(1);
    expect(fridayChimes[0].sound).toBe("chime");
    expect(fri.windows.dhuhr.start.getTime() - fridayChimes[0].at.getTime()).toBe(30 * 60_000);
    expect(getReminderEvents([dec1], DEFAULT_REMINDER_SETTINGS).some((x) => x.kind === "jumuah-early")).toBe(false);
  });

  it("has no Jumu'ah chime when the early reminder is turned off", () => {
    const fri = getDaySchedule("2026-12-04", DHAKA, DEFAULT_CALC_SETTINGS);
    const e = getReminderEvents(
      [fri],
      settings({ jumuah: { ...DEFAULT_REMINDER_SETTINGS.jumuah, earlyReminder: false } }),
    );
    expect(e.some((x) => x.kind === "jumuah-early")).toBe(false);
  });
});

describe("getReminderActions — what actually plays", () => {
  it("plays the start tone as Asr opens", () => {
    const a = tick("2026-12-01", "15:34:55", "2026-12-01", "15:35:02");
    expect(a.map((x) => `${x.prayer} ${x.kind} ${x.sound}`)).toEqual(["asr window-open notification"]);
  });

  it("plays nothing between events", () => {
    expect(tick("2026-12-01", "15:40:00", "2026-12-01", "15:40:05")).toEqual([]);
  });

  it("plays the Isha 2nd-third warning after midnight (it belongs to the previous day's Isha)", () => {
    const a = tick("2026-12-02", "01:39:58", "2026-12-02", "01:40:03");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ prayer: "isha", prayerDate: "2026-12-01", third: 2, sound: "end" });
  });

  it("plays nothing on the first check after startup (no replay of earlier events)", () => {
    expect(tick("2026-12-01", "15:35:00", "2026-12-01", "15:35:00", { lastCheckedAt: null })).toEqual([]);
  });

  it("plays nothing while the PC is locked", () => {
    expect(tick("2026-12-01", "15:34:55", "2026-12-01", "15:35:02", { isLocked: true })).toEqual([]);
  });

  it("plays nothing after waking from sleep, even if many events passed meanwhile", () => {
    // Asleep from noon to 17:30: Dhuhr warning, Asr start, Asr warning and Maghrib start all passed.
    expect(tick("2026-12-01", "12:00:00", "2026-12-01", "17:30:00")).toEqual([]);
  });

  it("still plays an event that is only seconds old (a slightly late timer)", () => {
    expect(tick("2026-12-01", "15:34:00", "2026-12-01", "15:36:30")).toHaveLength(1);
  });

  it("does not play an event more than 2 minutes old", () => {
    expect(tick("2026-12-01", "15:34:00", "2026-12-01", "15:37:01")).toEqual([]);
  });

  it("cancels the remaining sounds once the prayer is ticked", () => {
    const prayed = new Set([prayerKey("2026-12-01", "asr")]);
    expect(tick("2026-12-01", "16:35:58", "2026-12-01", "16:36:03", { prayed })).toEqual([]);
    // Without the tick the warning plays.
    expect(tick("2026-12-01", "16:35:58", "2026-12-01", "16:36:03")).toHaveLength(1);
  });

  it("cancels the after-midnight Isha warning when the previous day's Isha is ticked", () => {
    const prayed = new Set([prayerKey("2026-12-01", "isha")]);
    expect(tick("2026-12-02", "01:39:58", "2026-12-02", "01:40:03", { prayed })).toEqual([]);
  });

  it("plays a sound only once even if two of the same kind are due together", () => {
    // Friday with a 30-min mosque pre-reminder: the mosque chime and the Jumu'ah chime
    // both fall 30 min before Jumu'ah.
    const fri = getDaySchedule("2026-12-04", DHAKA, DEFAULT_CALC_SETTINGS);
    const s = settings({
      mosqueMode: { ...DEFAULT_REMINDER_SETTINGS.mosqueMode, enabled: true, preReminderMinutes: 30 },
    });
    const chimeAt = new Date(fri.windows.dhuhr.start.getTime() - 30 * 60_000);
    const due = getReminderEvents([fri], s).filter((x) => x.at.getTime() === chimeAt.getTime());
    expect(due.map((x) => x.kind).sort()).toEqual(["jumuah-early", "mosque-pre"]);

    const a = getReminderActions({
      now: new Date(chimeAt.getTime() + 2000),
      lastCheckedAt: new Date(chimeAt.getTime() - 3000),
      schedules: [fri],
      settings: s,
      prayed: new Set(),
      isLocked: false,
    });
    expect(a.map((x) => x.sound)).toEqual(["chime"]);
  });
});
