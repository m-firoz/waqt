import {
  isSameLocation,
  type NewLocation,
  type NewPrayerEvent,
  type PrayerEventType,
  type Prayer,
  type SettingsDocument,
  type Storage,
  type StoredLocation,
  type StoredPrayerEvent,
} from "@waqt/core";
import { migrate } from "./schema";
import type { SqlDriver } from "./sqlDriver";

export interface StorageOptions {
  /** Clock and id generator, replaceable in tests. */
  now?: () => Date;
  uuid?: () => string;
}

interface EventRow {
  id: string;
  device_id: string;
  prayer: Prayer;
  prayer_date: string;
  type: PrayerEventType;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

interface LocationRow {
  id: string;
  device_id: string;
  name: string;
  lat: number;
  lng: number;
  tz: string;
  source: StoredLocation["source"];
  last_used_at: string;
  created_at: string;
  updated_at: string;
}

const iso = (d: Date) => d.toISOString();

const toEvent = (r: EventRow): StoredPrayerEvent => ({
  id: r.id,
  deviceId: r.device_id,
  prayer: r.prayer,
  prayerDate: r.prayer_date,
  type: r.type,
  occurredAt: new Date(r.occurred_at),
  createdAt: new Date(r.created_at),
  updatedAt: new Date(r.updated_at),
});

const toLocation = (r: LocationRow): StoredLocation => ({
  id: r.id,
  deviceId: r.device_id,
  name: r.name,
  lat: r.lat,
  lng: r.lng,
  tz: r.tz,
  source: r.source,
  lastUsedAt: new Date(r.last_used_at),
  createdAt: new Date(r.created_at),
  updatedAt: new Date(r.updated_at),
});

/** Storage backed by SQLite (the Tauri SQL plugin in the app; Node's SQLite in tests). */
export class SqliteStorage implements Storage {
  private cachedDeviceId: string | undefined;
  private readonly now: () => Date;
  private readonly uuid: () => string;

  private constructor(
    private readonly db: SqlDriver,
    options: StorageOptions,
  ) {
    this.now = options.now ?? (() => new Date());
    this.uuid = options.uuid ?? (() => crypto.randomUUID());
  }

  /** Opens the storage, creating or upgrading the schema as needed. */
  static async open(db: SqlDriver, options: StorageOptions = {}): Promise<SqliteStorage> {
    await migrate(db);
    return new SqliteStorage(db, options);
  }

  async deviceId(): Promise<string> {
    if (this.cachedDeviceId) return this.cachedDeviceId;
    // INSERT OR IGNORE then read back: if two callers race, both end up with the same id.
    await this.db.execute("INSERT OR IGNORE INTO meta (key, value) VALUES ('device_id', $1)", [this.uuid()]);
    const [row] = await this.db.select<{ value: string }>("SELECT value FROM meta WHERE key = 'device_id'");
    this.cachedDeviceId = row.value;
    return row.value;
  }

  async addPrayerEvent(event: NewPrayerEvent): Promise<StoredPrayerEvent> {
    const now = this.now();
    const record: StoredPrayerEvent = {
      id: this.uuid(),
      deviceId: await this.deviceId(),
      prayer: event.prayer,
      prayerDate: event.prayerDate,
      type: event.type,
      occurredAt: event.occurredAt ?? now,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.execute(
      `INSERT INTO prayer_events (id, device_id, prayer, prayer_date, type, occurred_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [record.id, record.deviceId, record.prayer, record.prayerDate, record.type, iso(record.occurredAt), iso(now), iso(now)],
    );
    return record;
  }

  async listPrayerEvents(range: { from: string; to: string }): Promise<StoredPrayerEvent[]> {
    const rows = await this.db.select<EventRow>(
      `SELECT * FROM prayer_events WHERE prayer_date BETWEEN $1 AND $2 ORDER BY occurred_at, created_at, rowid`,
      [range.from, range.to],
    );
    return rows.map(toEvent);
  }

  async loadSettingsDocument(): Promise<unknown | null> {
    const [row] = await this.db.select<{ schema_version: number; data: string }>(
      "SELECT schema_version, data FROM settings WHERE singleton = 1",
    );
    if (!row) return null;
    try {
      return { schemaVersion: row.schema_version, data: JSON.parse(row.data) };
    } catch {
      // Damaged JSON: hand back something core's loadSettings will replace with defaults.
      return { schemaVersion: row.schema_version, data: undefined };
    }
  }

  async saveSettingsDocument(doc: SettingsDocument): Promise<void> {
    const now = iso(this.now());
    await this.db.execute(
      `INSERT INTO settings (id, singleton, device_id, schema_version, data, created_at, updated_at)
       VALUES ($1, 1, $2, $3, $4, $5, $5)
       ON CONFLICT (singleton) DO UPDATE SET
         schema_version = excluded.schema_version,
         data = excluded.data,
         updated_at = excluded.updated_at`,
      [this.uuid(), await this.deviceId(), doc.schemaVersion, JSON.stringify(doc.data), now],
    );
  }

  async useLocation(location: NewLocation): Promise<StoredLocation> {
    const now = this.now();
    const existing = (await this.listLocations()).find((l) => isSameLocation(l, location));
    if (existing) {
      await this.db.execute(
        `UPDATE locations SET tz = $1, source = $2, last_used_at = $3, updated_at = $3 WHERE id = $4`,
        [location.tz, location.source, iso(now), existing.id],
      );
      return { ...existing, tz: location.tz, source: location.source, lastUsedAt: now, updatedAt: now };
    }
    const record: StoredLocation = {
      id: this.uuid(),
      deviceId: await this.deviceId(),
      name: location.name,
      lat: location.lat,
      lng: location.lng,
      tz: location.tz,
      source: location.source,
      lastUsedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.execute(
      `INSERT INTO locations (id, device_id, name, lat, lng, tz, source, last_used_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8)`,
      [record.id, record.deviceId, record.name, record.lat, record.lng, record.tz, record.source, iso(now)],
    );
    return record;
  }

  async listLocations(): Promise<StoredLocation[]> {
    const rows = await this.db.select<LocationRow>("SELECT * FROM locations ORDER BY last_used_at DESC, rowid DESC");
    return rows.map(toLocation);
  }

  async lastUsedLocation(): Promise<StoredLocation | null> {
    return (await this.listLocations())[0] ?? null;
  }
}
