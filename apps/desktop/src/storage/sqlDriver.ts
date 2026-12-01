import Database from "@tauri-apps/plugin-sql";

/**
 * The two things the SQLite storage needs from a database. Queries use `$1, $2, …`
 * placeholders (the Tauri SQL plugin's documented syntax for SQLite). One statement per call.
 *
 * Always number placeholders in order of first appearance ($1 before $2 …); a number may be
 * reused later. (SQLite treats `$1` as a *named* parameter and numbers them by first
 * appearance, so out-of-order numbering would bind the wrong values.)
 */
export interface SqlDriver {
  execute(sql: string, params?: unknown[]): Promise<void>;
  select<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

/**
 * Opens Waqt's database through the Tauri SQL plugin. The file is created on first use in the
 * app's data folder (the plugin resolves the path; see the Milestone 5 notes).
 */
export async function openTauriDriver(path = "sqlite:waqt.db"): Promise<SqlDriver> {
  const db = await Database.load(path);
  return {
    async execute(sql, params = []) {
      await db.execute(sql, params);
    },
    select<T>(sql: string, params: unknown[] = []) {
      return db.select<T[]>(sql, params);
    },
  };
}
