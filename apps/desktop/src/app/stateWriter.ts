import { invoke } from "@tauri-apps/api/core";
import { buildStateFile, stateChanged, type StateFile } from "@waqt/core";
import type { Engine, Snapshot } from "./engine";
import { log } from "./log";

/** Rewrite at least this often even if nothing changed, so readers can tell Waqt is running. */
const MAX_AGE_MS = 60_000;

/**
 * Keeps `%APPDATA%\Waqt\state.json` up to date (spec §11): written whenever its content
 * changes (checked on every engine update, i.e. every few seconds) and at least once a minute.
 */
export function startStateWriter(engine: Engine): void {
  let last: StateFile | null = null;
  let lastWrite = 0;
  let writing = false;
  let reportedPath = false;

  engine.subscribe((snap: Snapshot) => {
    const state = buildStateFile({
      now: snap.now,
      location: snap.locationMissing ? null : snap.location,
      schedules: snap.schedules,
      settings: snap.settings.reminders,
      prayed: snap.prayed,
      pill: snap.pill,
      hijriLabel: snap.hijri?.date.label ?? null,
      ramadan: snap.ramadan,
    });
    if (writing || (!stateChanged(last, state) && Date.now() - lastWrite < MAX_AGE_MS)) return;
    writing = true;
    invoke<string>("write_state", { json: JSON.stringify(state, null, 2) })
      .then((path) => {
        last = state;
        lastWrite = Date.now();
        if (!reportedPath) {
          reportedPath = true;
          log("info", `state.json: ${path}`);
        }
      })
      .catch((e) => log("error", `state.json write failed: ${String(e)}`))
      .finally(() => (writing = false));
  });
}
