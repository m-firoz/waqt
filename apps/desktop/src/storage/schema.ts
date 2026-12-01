import type { SqlDriver } from "./sqlDriver";

/**
 * Database schema, as numbered steps. DB_MIGRATIONS[0] takes an empty database to version 1,
 * DB_MIGRATIONS[1] (when added) takes version 1 to 2, and so on. The version is kept in
 * SQLite's `PRAGMA user_version`. Never edit a released step — add a new one.
 */
export const DB_MIGRATIONS: readonly (readonly string[])[] = [
  [
    `CREATE TABLE IF NOT EXISTS meta (
       key   TEXT PRIMARY KEY,
       value TEXT NOT NULL
     )`,
    `CREATE TABLE IF NOT EXISTS prayer_events (
       id          TEXT PRIMARY KEY,
       device_id   TEXT NOT NULL,
       prayer      TEXT NOT NULL CHECK (prayer IN ('fajr','dhuhr','asr','maghrib','isha')),
       prayer_date TEXT NOT NULL CHECK (prayer_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
       type        TEXT NOT NULL CHECK (type IN ('prayed','unmarked')),
       occurred_at TEXT NOT NULL,
       created_at  TEXT NOT NULL,
       updated_at  TEXT NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS prayer_events_by_date ON prayer_events (prayer_date, prayer)`,
    `CREATE TABLE IF NOT EXISTS settings (
       id             TEXT PRIMARY KEY,
       singleton      INTEGER NOT NULL UNIQUE CHECK (singleton = 1),
       device_id      TEXT NOT NULL,
       schema_version INTEGER NOT NULL,
       data           TEXT NOT NULL,
       created_at     TEXT NOT NULL,
       updated_at     TEXT NOT NULL
     )`,
    `CREATE TABLE IF NOT EXISTS locations (
       id           TEXT PRIMARY KEY,
       device_id    TEXT NOT NULL,
       name         TEXT NOT NULL,
       lat          REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
       lng          REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
       tz           TEXT NOT NULL,
       source       TEXT NOT NULL CHECK (source IN ('auto','manual','custom')),
       last_used_at TEXT NOT NULL,
       created_at   TEXT NOT NULL,
       updated_at   TEXT NOT NULL
     )`,
  ],
];

export const DB_VERSION = DB_MIGRATIONS.length;

/** Brings the database up to DB_VERSION. Safe to run on every start. */
export async function migrate(db: SqlDriver): Promise<number> {
  const [{ user_version: current }] = await db.select<{ user_version: number }>("PRAGMA user_version");
  if (current > DB_VERSION) {
    throw new Error(`Database is from a newer version of Waqt (schema ${current}; this version knows ${DB_VERSION}).`);
  }
  for (let v = current; v < DB_VERSION; v++) {
    for (const statement of DB_MIGRATIONS[v]) await db.execute(statement);
    // PRAGMA can't take bound parameters; the value is our own integer.
    await db.execute(`PRAGMA user_version = ${v + 1}`);
  }
  return current;
}
