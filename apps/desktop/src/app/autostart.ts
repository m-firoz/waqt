import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";

/**
 * Makes "launch on Windows startup" match the setting. Skipped in development builds, so the
 * debug executable is never registered to start with Windows.
 */
export async function syncAutostart(wanted: boolean): Promise<"skipped-dev" | "enabled" | "disabled" | "unchanged"> {
  if (!import.meta.env.PROD) return "skipped-dev";
  const on = await isEnabled();
  if (wanted && !on) {
    await enable();
    return "enabled";
  }
  if (!wanted && on) {
    await disable();
    return "disabled";
  }
  return "unchanged";
}
