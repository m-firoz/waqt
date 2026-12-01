import { DatabaseSync } from "node:sqlite";
import type { SqlDriver } from "../src/storage/sqlDriver";

/**
 * A SqlDriver over Node's built-in SQLite, so the real schema and queries can be tested
 * without launching the app. Node binds `?1, ?2…` but not `$1, $2…`, so placeholders are
 * translated; both forms refer to parameters by number.
 */
export function nodeSqliteDriver(db: DatabaseSync = new DatabaseSync(":memory:")): SqlDriver & { db: DatabaseSync } {
  const translate = (sql: string) => sql.replace(/\$(\d+)/g, "?$1");
  return {
    db,
    async execute(sql, params = []) {
      db.prepare(translate(sql)).run(...(params as never[]));
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return db.prepare(translate(sql)).all(...(params as never[])) as T[];
    },
  };
}
