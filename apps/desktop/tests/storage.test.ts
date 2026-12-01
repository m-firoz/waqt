import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, toSettingsDocument } from "@waqt/core";
import { DB_VERSION, migrate } from "../src/storage/schema";
import { MemoryStorage } from "../src/storage/memoryStorage";
import { SqliteStorage } from "../src/storage/sqliteStorage";
import { nodeSqliteDriver } from "./nodeSqliteDriver";
import { steppingClock, storageContract } from "./storageContract";

storageContract("SQLite", () => SqliteStorage.open(nodeSqliteDriver(), { now: steppingClock() }));
storageContract("in-memory", async () => new MemoryStorage({ now: steppingClock() }));

describe("SQLite specifics", () => {
  it("creates the schema and records its version", async () => {
    const driver = nodeSqliteDriver();
    await SqliteStorage.open(driver);
    const tables = await driver.select<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    expect(tables.map((t) => t.name)).toEqual(["locations", "meta", "prayer_events", "settings"]);
    const [{ user_version }] = await driver.select<{ user_version: number }>("PRAGMA user_version");
    expect(user_version).toBe(DB_VERSION);
  });

  it("is safe to open again (migrations don't re-run or lose data)", async () => {
    const driver = nodeSqliteDriver();
    const first = await SqliteStorage.open(driver);
    await first.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "prayed" });
    const id = await first.deviceId();
    expect(await migrate(driver)).toBe(DB_VERSION);
    const second = await SqliteStorage.open(driver);
    expect(await second.deviceId()).toBe(id);
    expect(await second.listPrayerEvents({ from: "2026-12-01", to: "2026-12-01" })).toHaveLength(1);
  });

  it("keeps everything after closing and reopening the database file", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "waqt-test-"));
    const file = join(dir, "waqt.db");
    try {
      const db1 = new DatabaseSync(file);
      const s1 = await SqliteStorage.open(nodeSqliteDriver(db1));
      const id = await s1.deviceId();
      await s1.addPrayerEvent({ prayer: "fajr", prayerDate: "2026-12-01", type: "prayed" });
      await s1.saveSettingsDocument(toSettingsDocument({ ...DEFAULT_SETTINGS, hijriOffsetDays: -1 }));
      await s1.useLocation({ name: "Dhaka", lat: 23.81, lng: 90.41, tz: "Asia/Dhaka", source: "auto" });
      db1.close();

      const db2 = new DatabaseSync(file);
      const s2 = await SqliteStorage.open(nodeSqliteDriver(db2));
      expect(await s2.deviceId()).toBe(id);
      expect(await s2.listPrayerEvents({ from: "2026-12-01", to: "2026-12-01" })).toHaveLength(1);
      expect(loadSettings(await s2.loadSettingsDocument()).settings.hijriOffsetDays).toBe(-1);
      expect((await s2.lastUsedLocation())?.name).toBe("Dhaka");
      db2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stores timestamps as UTC ISO text", async () => {
    const driver = nodeSqliteDriver();
    const s = await SqliteStorage.open(driver, { now: () => new Date("2026-12-01T10:15:00.000Z") });
    await s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "prayed" });
    const [row] = await driver.select<Record<string, string>>("SELECT occurred_at, created_at, updated_at FROM prayer_events");
    expect(row).toEqual({
      occurred_at: "2026-12-01T10:15:00.000Z",
      created_at: "2026-12-01T10:15:00.000Z",
      updated_at: "2026-12-01T10:15:00.000Z",
    });
  });

  it("keeps a single settings row, with its creation time preserved", async () => {
    const clock = steppingClock();
    const driver = nodeSqliteDriver();
    const s = await SqliteStorage.open(driver, { now: clock });
    await s.saveSettingsDocument(toSettingsDocument(DEFAULT_SETTINGS));
    await s.saveSettingsDocument(toSettingsDocument({ ...DEFAULT_SETTINGS, hijriOffsetDays: 1 }));
    const rows = await driver.select<{ id: string; created_at: string; updated_at: string }>("SELECT id, created_at, updated_at FROM settings");
    expect(rows).toHaveLength(1);
    expect(rows[0].updated_at > rows[0].created_at).toBe(true);
  });

  it("falls back to defaults if the stored settings JSON is damaged", async () => {
    const driver = nodeSqliteDriver();
    const s = await SqliteStorage.open(driver);
    await s.saveSettingsDocument(toSettingsDocument(DEFAULT_SETTINGS));
    await driver.execute("UPDATE settings SET data = '{not json'");
    const loaded = loadSettings(await s.loadSettingsDocument());
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("rejects bad data at the database level", async () => {
    const driver = nodeSqliteDriver();
    const s = await SqliteStorage.open(driver);
    await expect(s.addPrayerEvent({ prayer: "tahajjud" as never, prayerDate: "2026-12-01", type: "prayed" })).rejects.toThrow();
    await expect(s.addPrayerEvent({ prayer: "asr", prayerDate: "1 Dec", type: "prayed" })).rejects.toThrow();
    await expect(s.addPrayerEvent({ prayer: "asr", prayerDate: "2026-12-01", type: "missed" as never })).rejects.toThrow();
  });

  it("refuses a database from a newer version of Waqt", async () => {
    const driver = nodeSqliteDriver();
    await driver.execute(`PRAGMA user_version = ${DB_VERSION + 1}`);
    await expect(SqliteStorage.open(driver)).rejects.toThrow(/newer version/);
  });
});
