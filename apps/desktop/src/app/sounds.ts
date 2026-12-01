import { invoke } from "@tauri-apps/api/core";
import type { Sound, ThemeSound } from "@waqt/core";
import { getTheme, themeAssetUrl } from "../theme/themes";
import { log } from "./log";

const THEME_SOUND: Record<Exclude<Sound, "adhan">, ThemeSound> = { notification: "start", end: "end", chime: "chime" };
const bytesCache = new Map<string, Uint8Array>();

async function themeSoundBytes(themeId: string, sound: ThemeSound): Promise<Uint8Array | null> {
  const theme = getTheme(themeId);
  const path = theme.sounds[sound];
  const url = path ? themeAssetUrl(theme, path) : null;
  if (!url) return null;
  let bytes = bytesCache.get(url);
  if (!bytes) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
    bytesCache.set(url, bytes);
  }
  return bytes;
}

/**
 * Play one of Waqt's sounds through the Rust audio player (src-tauri/src/audio.rs).
 * - The adhan is the user's own file; if none is chosen or it can't be played, the start tone
 *   plays instead so a prayer never opens in silence by mistake.
 * - Start/end/chime use the theme's own sound when it has one, else the built-in one.
 * Returns false if nothing played (the PC is locked/asleep, or there's no audio output).
 */
export async function playSound(sound: Sound, adhanFile: string | null, themeId: string): Promise<boolean> {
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
  try {
    const bytes = await themeSoundBytes(themeId, THEME_SOUND[sound]);
    if (bytes) return await invoke<boolean>("play_sound_bytes", bytes);
  } catch (e) {
    log("warn", `Theme sound '${sound}' couldn't play (${String(e)}); using the built-in one`);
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
