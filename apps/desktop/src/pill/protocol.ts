import type { PillMode, PillStyle } from "@waqt/core";

/** Messages between the main window (which owns the logic) and the pill window (which only draws). */
export const PILL_EVENTS = {
  /** main → pill: what to show. */
  state: "waqt://pill-state",
  /** pill → main: "I've loaded, send me the state". */
  ready: "waqt://pill-ready",
  /** pill → main: the size the pill's content needs (logical px). */
  size: "waqt://pill-size",
  /** pill → main: something the user chose. */
  action: "waqt://pill-action",
} as const;

export interface PillView {
  label: string;
  mode: PillMode;
  canTick: boolean;
  /** e.g. "Asr" — for the ✓ button's tooltip. */
  tickName?: string;
  /** The current theme's CSS (fonts + variables), so the pill matches the panel. */
  themeCss: string;
  /** The user's pill look (colours, font, size, blob). */
  pillStyle: PillStyle;
}

export interface PillSize {
  width: number;
  height: number;
}

export type PillAction = "tick" | "hide-hour" | "hide-next-prayer" | "turn-off";
