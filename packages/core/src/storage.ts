/**
 * The Storage interface (Section 10 of the spec). Only types live here — implementations
 * (SQLite in the desktop app; a sync-backed adapter in v2) live outside core.
 *
 * Rules every implementation follows:
 * - IDs are UUIDs; every record carries the install's `deviceId`.
 * - `createdAt` / `updatedAt` are UTC.
 * - Prayer events are append-only: undoing a tick appends an `unmarked` event.
 */
import type { PrayerEvent, PrayerEventType } from "./log";
import type { Prayer } from "./prayers";
import type { PrayerLocation } from "./schedule";
import type { SettingsDocument } from "./settings";

export interface RecordMeta {
  id: string;
  deviceId: string;
  createdAt: Date;
  updatedAt: Date;
}

export type StoredPrayerEvent = PrayerEvent & RecordMeta;

export type LocationSource = "auto" | "manual" | "custom";

export interface StoredLocation extends PrayerLocation, RecordMeta {
  source: LocationSource;
  lastUsedAt: Date;
}

export interface NewPrayerEvent {
  prayer: Prayer;
  prayerDate: string;
  type: PrayerEventType;
  /** Defaults to now. */
  occurredAt?: Date;
}

export interface NewLocation extends PrayerLocation {
  source: LocationSource;
}

export interface Storage {
  /** This install's id, created on first use and then fixed. */
  deviceId(): Promise<string>;

  /** Append a tick/untick. Never edits or deletes earlier events. */
  addPrayerEvent(event: NewPrayerEvent): Promise<StoredPrayerEvent>;
  /** Events whose prayerDate is within [from, to] (YYYY-MM-DD, inclusive), oldest first. */
  listPrayerEvents(range: { from: string; to: string }): Promise<StoredPrayerEvent[]>;

  /** The stored settings document as saved (pass it to core's loadSettings), or null if none yet. */
  loadSettingsDocument(): Promise<unknown | null>;
  saveSettingsDocument(doc: SettingsDocument): Promise<void>;

  /**
   * Remember a location as the one in use now. The same place (same name and coordinates
   * within ~10 m) updates the existing record instead of adding a new one.
   */
  useLocation(location: NewLocation): Promise<StoredLocation>;
  /** Saved locations, most recently used first. */
  listLocations(): Promise<StoredLocation[]>;
  /** The most recently used location, or null on first run. */
  lastUsedLocation(): Promise<StoredLocation | null>;
}

/** Same place? Same name and coordinates within 0.0001° (~10 m). */
export function isSameLocation(a: PrayerLocation, b: PrayerLocation): boolean {
  return a.name === b.name && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lng - b.lng) < 1e-4;
}
