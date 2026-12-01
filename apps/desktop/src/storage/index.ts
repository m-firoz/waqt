import { loadSettings, toSettingsDocument, type Settings, type Storage } from "@waqt/core";
import { SqliteStorage } from "./sqliteStorage";
import { openTauriDriver } from "./sqlDriver";

export { MemoryStorage } from "./memoryStorage";
export { SqliteStorage } from "./sqliteStorage";

/** Opens Waqt's on-disk storage (SQLite through the Tauri SQL plugin). */
export async function openStorage(): Promise<Storage> {
  return SqliteStorage.open(await openTauriDriver());
}

/**
 * Loads settings, upgrading or repairing them if needed, and writes them back when anything
 * changed (first run, an upgrade, or a repaired value) so the stored copy is always current.
 */
export async function loadAndRepairSettings(storage: Storage): Promise<{ settings: Settings; issues: string[] }> {
  const stored = await storage.loadSettingsDocument();
  const { settings, issues, migratedFrom } = loadSettings(stored);
  if (stored === null || migratedFrom !== undefined || issues.length > 0) {
    await storage.saveSettingsDocument(toSettingsDocument(settings));
  }
  return { settings, issues };
}
