/**
 * @waqt/core — pure prayer-time and reminder logic.
 *
 * Rule: nothing in this package may import Tauri, the DOM, storage or OS APIs,
 * so it can be reused unchanged by the future phone PWA.
 */

export * from "./prayers";
export * from "./calcSettings";
export * from "./schedule";
export * from "./reminders";
export * from "./reminderClock";
export * from "./pill";
export * from "./log";
export * from "./settings";
export * from "./hijri";
export * from "./storage";
export * from "./tray";
export * from "./geo";
export * from "./panel";
export * from "./theme";
export * from "./stateFile";
export { STRINGS, formatClock, formatCountdown, formatMinutes } from "./strings";
export {
  addDays,
  isValidLocalDate,
  isValidTimeZone,
  localDateOf,
  weekdayOf,
} from "./time";
