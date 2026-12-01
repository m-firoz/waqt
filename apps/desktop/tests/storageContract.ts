import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  adjustHijriOffset,
  loadSettings,
  prayedSet,
  prayerKey,
  toSettingsDocument,
  type Storage,
} from "@waqt/core";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A clock that moves forward one second on every read, so timestamps are distinct and ordered. */
export function steppingClock(startIso = "2026-12-01T09:00:00.000Z") {
  let t = new Date(startIso).getTime();
  return () => new Date((t += 1000));
}

const DHAKA = { name: "Dhaka", lat: 23.8103, lng: 90.4125, tz: "Asia/Dhaka" };
const CHATTOGRAM = { name: "Chattogram", lat: 22.3569, lng: 91.7832, tz: "Asia/Dhaka" };

/**
 * Behaviour every Storage implementation must have. Run against each implementation
 * (SQLite, in-memory, and later the sync adapter) so they can't drift apart.
 */
export function storageContract(name: string, make: () => Promise<Storage>) {
  describe(`Storage contract: ${name}`, () => {
    describe("device id", () => {
      it("is a UUID and stays the same", async () => {
        const s = await make();
        const id = await s.deviceId();
        expect(id).toMatch(UUID_RE);
        expect(await s.deviceId()).toBe(id);
      });
    });

    describe("prayer events", () => {
      it("stores a tick with a UUID, device id and UTC timestamps", async () => {
        const s = await make();
        const e = await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "prayed" });
        expect(e.id).toMatch(UUID_RE);
        expect(e.deviceId).toBe(await s.deviceId());
        expect(e.occurredAt).toBeInstanceOf(Date);
        expect(e.createdAt.getTime()).toBe(e.updatedAt.getTime());
        const [read] = await s.listPrayerEvents({ from: "2026-12-01", to: "2026-12-01" });
        expect(read).toEqual(e);
      });

      it("keeps an explicit occurredAt (ticking a past prayer later)", async () => {
        const s = await make();
        const when = new Date("2026-11-28T14:00:00.000Z");
        await s.addPrayerEvent({ prayer: "fajr", prayerDate: "2026-11-28", type: "prayed", occurredAt: when });
        const [read] = await s.listPrayerEvents({ from: "2026-11-28", to: "2026-11-28" });
        expect(read.occurredAt).toEqual(when);
      });

      it("is append-only: untick adds an event, and the log still resolves correctly", async () => {
        const s = await make();
        await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "prayed" });
        await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "unmarked" });
        await s.addPrayerEvent({ prayer: "isha", prayerDate: "2026-12-01", type: "prayed" });
        const events = await s.listPrayerEvents({ from: "2026-12-01", to: "2026-12-01" });
        expect(events.map((e) => `${e.prayer} ${e.type}`)).toEqual(["asr prayed", "asr unmarked", "isha prayed"]);
        const ticked = prayedSet(events);
        expect(ticked.has(prayerKey("2026-12-01", "asr"))).toBe(false);
        expect(ticked.has(prayerKey("2026-12-01", "isha"))).toBe(true);
      });

      it("lists by prayer date, inclusive, oldest first", async () => {
        const s = await make();
        for (const d of ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]) {
          await s.addPrayerEvent({ prayer: "dhuhr", prayerDate: d, type: "prayed" });
        }
        const got = await s.listPrayerEvents({ from: "2026-11-30", to: "2026-12-01" });
        expect(got.map((e) => e.prayerDate)).toEqual(["2026-11-30", "2026-12-01"]);
        expect(await s.listPrayerEvents({ from: "2027-01-01", to: "2027-01-31" })).toEqual([]);
      });

      it("orders by when it happened, not when it was recorded", async () => {
        const s = await make();
        await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "unmarked", occurredAt: new Date("2026-12-01T12:00:00Z") });
        await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "prayed", occurredAt: new Date("2026-12-01T10:00:00Z") });
        const got = await s.listPrayerEvents({ from: "2026-12-01", to: "2026-12-01" });
        expect(got.map((e) => e.type)).toEqual(["prayed", "unmarked"]);
      });
    });

    describe("settings", () => {
      it("has nothing stored on first run", async () => {
        const s = await make();
        expect(await s.loadSettingsDocument()).toBeNull();
        expect(loadSettings(await s.loadSettingsDocument()).settings).toEqual(DEFAULT_SETTINGS);
      });

      it("round-trips the settings document", async () => {
        const s = await make();
        const changed = adjustHijriOffset(DEFAULT_SETTINGS, -1);
        await s.saveSettingsDocument(toSettingsDocument(changed));
        expect(loadSettings(await s.loadSettingsDocument())).toEqual({ settings: changed, issues: [] });
      });

      it("keeps only the latest save", async () => {
        const s = await make();
        await s.saveSettingsDocument(toSettingsDocument(adjustHijriOffset(DEFAULT_SETTINGS, 1)));
        await s.saveSettingsDocument(toSettingsDocument(adjustHijriOffset(DEFAULT_SETTINGS, -2)));
        expect(loadSettings(await s.loadSettingsDocument()).settings.hijriOffsetDays).toBe(-2);
      });
    });

    describe("locations", () => {
      it("has no location on first run", async () => {
        const s = await make();
        expect(await s.lastUsedLocation()).toBeNull();
        expect(await s.listLocations()).toEqual([]);
      });

      it("remembers the location in use", async () => {
        const s = await make();
        const saved = await s.useLocation({ ...DHAKA, source: "auto" });
        expect(saved).toMatchObject({ ...DHAKA, source: "auto" });
        expect(saved.id).toMatch(UUID_RE);
        expect(await s.lastUsedLocation()).toEqual(saved);
      });

      it("updates the same place instead of duplicating it", async () => {
        const s = await make();
        const first = await s.useLocation({ ...DHAKA, source: "auto" });
        const again = await s.useLocation({ ...DHAKA, lat: DHAKA.lat + 0.00001, source: "manual" });
        expect(again.id).toBe(first.id);
        expect(again.source).toBe("manual");
        expect(again.lastUsedAt.getTime()).toBeGreaterThan(first.lastUsedAt.getTime());
        expect(await s.listLocations()).toHaveLength(1);
      });

      it("lists places most recently used first", async () => {
        const s = await make();
        await s.useLocation({ ...DHAKA, source: "auto" });
        await s.useLocation({ ...CHATTOGRAM, source: "auto" });
        expect((await s.listLocations()).map((l) => l.name)).toEqual(["Chattogram", "Dhaka"]);
        await s.useLocation({ ...DHAKA, source: "manual" });
        expect((await s.listLocations()).map((l) => l.name)).toEqual(["Dhaka", "Chattogram"]);
        expect((await s.lastUsedLocation())?.name).toBe("Dhaka");
      });
    });
  });
}
