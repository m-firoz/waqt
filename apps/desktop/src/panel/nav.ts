import { invoke } from "@tauri-apps/api/core";

export type Tab = "today" | "log" | "settings" | "about";

let setter: ((tab: Tab) => void) | null = null;
let pending: Tab | null = null;

/** Called by the panel once mounted; returns any tab requested before then. */
export function registerTabSetter(fn: (tab: Tab) => void): Tab | null {
  setter = fn;
  const p = pending;
  pending = null;
  return p;
}

/** Show the panel on a given tab (e.g. the tray's "Settings…"). */
export function openPanel(tab: Tab): void {
  if (setter) setter(tab);
  else pending = tab;
  void invoke("show_panel");
}
