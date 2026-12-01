import {
  isSameLocation,
  type NewLocation,
  type NewPrayerEvent,
  type SettingsDocument,
  type Storage,
  type StoredLocation,
  type StoredPrayerEvent,
} from "@waqt/core";
import type { StorageOptions } from "./sqliteStorage";

/**
 * Storage kept in memory only — for tests and previews. Behaves exactly like SqliteStorage
 * (both pass the same contract tests) but forgets everything when closed.
 */
export class MemoryStorage implements Storage {
  private readonly id: string;
  private readonly events: StoredPrayerEvent[] = [];
  private readonly locations: StoredLocation[] = [];
  private settings: string | null = null;
  private readonly now: () => Date;
  private readonly uuid: () => string;

  constructor(options: StorageOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.uuid = options.uuid ?? (() => crypto.randomUUID());
    this.id = this.uuid();
  }

  async deviceId() {
    return this.id;
  }

  async addPrayerEvent(event: NewPrayerEvent): Promise<StoredPrayerEvent> {
    const now = this.now();
    const record: StoredPrayerEvent = {
      id: this.uuid(),
      deviceId: this.id,
      prayer: event.prayer,
      prayerDate: event.prayerDate,
      type: event.type,
      occurredAt: event.occurredAt ?? now,
      createdAt: now,
      updatedAt: now,
    };
    this.events.push(record);
    return { ...record };
  }

  async listPrayerEvents(range: { from: string; to: string }) {
    return this.events
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => e.prayerDate >= range.from && e.prayerDate <= range.to)
      .sort(
        (a, b) =>
          a.e.occurredAt.getTime() - b.e.occurredAt.getTime() ||
          a.e.createdAt.getTime() - b.e.createdAt.getTime() ||
          a.i - b.i,
      )
      .map(({ e }) => ({ ...e }));
  }

  async loadSettingsDocument(): Promise<unknown | null> {
    return this.settings === null ? null : JSON.parse(this.settings);
  }

  async saveSettingsDocument(doc: SettingsDocument) {
    // Stored as JSON text, like the database, so callers can't mutate what's saved.
    this.settings = JSON.stringify(doc);
  }

  async useLocation(location: NewLocation): Promise<StoredLocation> {
    const now = this.now();
    const existing = this.locations.find((l) => isSameLocation(l, location));
    if (existing) {
      Object.assign(existing, { tz: location.tz, source: location.source, lastUsedAt: now, updatedAt: now });
      return { ...existing };
    }
    const record: StoredLocation = {
      ...location,
      id: this.uuid(),
      deviceId: this.id,
      lastUsedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.locations.push(record);
    return { ...record };
  }

  async listLocations() {
    return this.locations
      .map((l, i) => ({ l, i }))
      .sort((a, b) => b.l.lastUsedAt.getTime() - a.l.lastUsedAt.getTime() || b.i - a.i)
      .map(({ l }) => ({ ...l }));
  }

  async lastUsedLocation() {
    return (await this.listLocations())[0] ?? null;
  }
}
