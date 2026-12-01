import { describe, expect, it } from "vitest";
import {
  DEFAULT_CALC_SETTINGS,
  canTick,
  getDaySchedule,
  prayedSet,
  prayerKey,
  type PrayerEvent,
} from "./index";
import { DHAKA, at } from "./testUtils";

const ev = (prayerDate: string, prayer: PrayerEvent["prayer"], type: PrayerEvent["type"], iso: string): PrayerEvent => ({
  prayer,
  prayerDate,
  type,
  occurredAt: new Date(iso),
});

describe("prayedSet", () => {
  it("is empty with no events — unticked prayers are just blank", () => {
    expect(prayedSet([]).size).toBe(0);
  });

  it("marks a ticked prayer", () => {
    const s = prayedSet([ev("2026-12-01", "asr", "prayed", "2026-12-01T10:00:00Z")]);
    expect(s.has(prayerKey("2026-12-01", "asr"))).toBe(true);
    expect(s.has(prayerKey("2026-12-01", "dhuhr"))).toBe(false);
  });

  it("lets a later 'unmarked' undo a tick, and a later 'prayed' redo it", () => {
    const undone = [
      ev("2026-12-01", "asr", "prayed", "2026-12-01T10:00:00Z"),
      ev("2026-12-01", "asr", "unmarked", "2026-12-01T10:01:00Z"),
    ];
    expect(prayedSet(undone).size).toBe(0);
    expect(prayedSet([...undone, ev("2026-12-01", "asr", "prayed", "2026-12-01T10:02:00Z")]).size).toBe(1);
  });

  it("decides by time, not list order", () => {
    const s = prayedSet([
      ev("2026-12-01", "asr", "unmarked", "2026-12-01T10:05:00Z"),
      ev("2026-12-01", "asr", "prayed", "2026-12-01T10:00:00Z"),
    ]);
    expect(s.size).toBe(0);
  });

  it("keeps different days apart (ticking yesterday doesn't tick today)", () => {
    const s = prayedSet([ev("2026-11-30", "fajr", "prayed", "2026-12-01T10:00:00Z")]);
    expect(s.has(prayerKey("2026-11-30", "fajr"))).toBe(true);
    expect(s.has(prayerKey("2026-12-01", "fajr"))).toBe(false);
  });
});

describe("canTick", () => {
  const dec1 = getDaySchedule("2026-12-01", DHAKA, DEFAULT_CALC_SETTINGS);

  it("allows ticking once the window has opened, with no limit on how long ago", () => {
    expect(canTick(dec1, "asr", at("2026-12-01", "15:35"))).toBe(true);
    expect(canTick(dec1, "asr", at("2026-12-25", "09:00"))).toBe(true);
  });

  it("doesn't allow ticking a prayer that hasn't started", () => {
    expect(canTick(dec1, "asr", at("2026-12-01", "15:34"))).toBe(false);
  });
});
