import { invoke } from "@tauri-apps/api/core";
import type { Sound } from "@waqt/core";
import { log } from "./log";

/**
 * Play one of Waqt's sounds through the Rust audio player (src-tauri/src/audio.rs).
 * The adhan is the user's own file; if none is chosen or it can't be played, the normal
 * start tone plays instead so a prayer never opens in silence by mistake.
 * Returns false if nothing played (the PC is locked/asleep, or there's no audio output).
 */
export async function playSound(sound: Sound, adhanFile: string | null): Promise<boolean> {
  if (sound === "adhan") {
    if (adhanFile) {
      try {
        return await invoke<boolean>("play_sound", { kind: "file", path: adhanFile });
      } catch (e) {
        log("warn", `Adhan file couldn't play (${String(e)}); using the start tone`);
      }
    }
    sound = "notification";
  }
  const kind = sound === "notification" ? "start" : sound;
  try {
    return await invoke<boolean>("play_sound", { kind });
  } catch (e) {
    log("error", `Sound '${kind}' couldn't play: ${String(e)}`);
    return false;
  }
}

export function stopSound(): Promise<void> {
  return invoke("stop_sound");
}
