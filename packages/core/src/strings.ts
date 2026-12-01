/**
 * Every user-facing string the core produces, in one place (English only for v1;
 * kept central so Bangla can be added later).
 */
import type { ForbiddenKind } from "./schedule";

const ORDINAL = { 1: "1st", 2: "2nd" } as const;

/** Countdown as h:mm, rounded up to the whole minute (so it never shows 0:00 while time remains). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 60_000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** Whole minutes, rounded up. */
export function formatMinutes(ms: number): string {
  return `${Math.max(0, Math.ceil(ms / 60_000))}m`;
}

export const STRINGS = {
  jumuah: "Jumu'ah",
  open: (name: string, remaining: string) => `${name} · ${remaining}`,
  endsIn: (name: string, minutes: string) => `${name} ends in ${minutes}`,
  upcoming: (name: string, remaining: string) => `${name} in ${remaining}`,
  ishaSecondThird: (remaining: string) => `Isha · 2nd third · ${remaining}`,
  ishaThirdEndsIn: (third: 1 | 2, minutes: string) => `Isha · ${ORDINAL[third]} third ends in ${minutes}`,
  ishaUntilFajr: (remaining: string) => `Isha · Fajr in ${remaining}`,
  forbidden: (kind: ForbiddenKind) => `Don't pray now — ${kind === "zawal" ? "zawal" : kind}`,
  tahajjud: (remaining: string) => `Tahajjud · best time · Fajr in ${remaining}`,
  tahajjudRamadan: (remaining: string) => `Tahajjud · suhoor ends in ${remaining}`,
  iftar: (remaining: string) => `Iftar · ${remaining}`,
  suhoorEnds: (remaining: string) => `Suhoor ends · ${remaining}`,
} as const;
