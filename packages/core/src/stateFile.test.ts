import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  DEFAULT_REMINDER_SETTINGS,
  buildStateFile,
  getPillState,
  getSchedulesAround,
  prayerKey,
  stateChanged,
} from "./index";
import { DHAKA, at, local } from "./testUtils";

function state(date: string, time: string, prayedKeys: [string, string][] = [], location = DHAKA as typeof DHAKA | null) {
  const now = at(date, time);
  const schedules = getSchedulesAround(now, DHAKA, DEFAULT_CALC_SETTINGS);
  const prayed = new Set(prayedKeys.map(([d, p]) => prayerKey(d, p as "asr")));
  const pill = getPillState({ now, schedules, settings: DEFAULT_REMINDER_SETTINGS, prayed, ramadan: false });
  return buildStateFile({
    now,
    location,
    schedules,
    settings: DEFAULT_REMINDER_SETTINGS,
    prayed,
    pill,
    hijriLabel: "21 Jumada al-Akhirah 1448",
    ramadan: false,
  });
}

describe("state.json (Dhaka, 1 Dec 2026)", () => {
  it("during Asr: current open, next Maghrib", () => {
    const s = state("2026-12-01", "15:40");
    expect(s).toMatchObject({
      version: 1,
      location: { name: "Dhaka", tz: "Asia/Dhaka" },
      hijri: "21 Jumada al-Akhirah 1448",
      current: { prayer: "asr", name: "Asr", status: "open", prayed: false },
      next: { prayer: "maghrib", name: "Maghrib" },
      forbidden: null,
      tahajjud: false,
      label: "Asr · 1:16",
    });
    expect(local(new Date(s.current!.endsAt))).toBe("2026-12-01 16:56");
    expect(local(new Date(s.next!.startsAt))).toBe("2026-12-01 17:11");
    expect(s.updatedAt).toBe(at("2026-12-01", "15:40").toISOString());
  });

  it("is 'closing' from the end-tone moment", () => {
    expect(state("2026-12-01", "16:40").current?.status).toBe("closing");
  });

  it("keeps current (marked prayed) after a tick", () => {
    expect(state("2026-12-01", "15:40", [["2026-12-01", "asr"]]).current).toMatchObject({ prayer: "asr", prayed: true });
  });

  it("has no current prayer between prayers, and reports a forbidden time", () => {
    const s = state("2026-12-01", "06:30");
    expect(s.current).toBeNull();
    expect(s.forbidden?.kind).toBe("sunrise");
    expect(s.next?.prayer).toBe("dhuhr");
  });

  it("during the sunset band: no current prayer (Asr has ended), forbidden sunset", () => {
    const s = state("2026-12-01", "17:00");
    expect(s.current).toBeNull();
    expect(s.forbidden?.kind).toBe("sunset");
  });

  it("after midnight: last night's Isha is current, Tahajjud flagged in the last third", () => {
    const s = state("2026-12-02", "03:00");
    expect(s.current).toMatchObject({ prayer: "isha", status: "open" });
    expect(s.tahajjud).toBe(true);
    expect(s.next?.prayer).toBe("fajr");
  });

  it("Isha is 'closing' before the end of the 1st third", () => {
    expect(state("2026-12-01", "21:20").current?.status).toBe("closing");
  });

  it("names Dhuhr Jumu'ah on Fridays", () => {
    expect(state("2026-12-04", "09:00").next).toMatchObject({ prayer: "dhuhr", name: "Jumu'ah" });
  });

  it("with no location yet, has no prayers", () => {
    expect(state("2026-12-01", "15:40", [], null)).toMatchObject({ location: null, current: null, next: null });
  });
});

describe("stateChanged", () => {
  it("ignores updatedAt but sees any other change", () => {
    const a = state("2026-12-01", "15:40");
    const b = { ...a, updatedAt: "later" };
    expect(stateChanged(a, b)).toBe(false);
    expect(stateChanged(a, { ...b, label: "Asr · 1:15" })).toBe(true);
    expect(stateChanged(null, a)).toBe(true);
  });
});
