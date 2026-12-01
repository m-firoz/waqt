import { prayerKey } from "./log";
import { PRAYERS, PRAYER_LABELS, type Prayer } from "./prayers";
import type { ReminderSettings } from "./reminders";
import type { DaySchedule, ForbiddenKind, PrayerWindow } from "./schedule";
import { STRINGS, formatCountdown, formatMinutes } from "./strings";
import { addMinutes } from "./time";

export type PillMode = "neutral" | "open" | "closing" | "forbidden" | "tahajjud";

export interface PillState {
  mode: PillMode;
  /** The text shown, e.g. "Asr · 0:42", "Asr ends in 18m". */
  label: string;
  /** The prayer the pill is about (the open one, or the next one when neutral). */
  prayer?: Prayer;
  prayerDate?: string;
  /** What the countdown in `label` counts to. */
  countdownTo?: Date;
  /** The forbidden band being shown, in forbidden mode. */
  forbidden?: ForbiddenKind;
  /** True when the pill's "✓ prayed" action applies (an open, unticked prayer). */
  canTick: boolean;
  /** Ramadan countdown targets (present only when Ramadan mode is on). */
  ramadan?: { suhoorEndsAt?: Date; iftarAt?: Date };
}

export interface PillInput {
  now: Date;
  schedules: readonly DaySchedule[];
  settings: ReminderSettings;
  prayed: ReadonlySet<string>;
  /** Ramadan mode in effect (auto from the Hijri month, or the manual override — decided by the caller). */
  ramadan: boolean;
}

interface Located {
  schedule: DaySchedule;
  window: PrayerWindow;
}

function prayerName(prayer: Prayer, schedule: DaySchedule, settings: ReminderSettings): string {
  if (prayer === "dhuhr" && schedule.isFriday && settings.jumuah.enabled) return STRINGS.jumuah;
  return PRAYER_LABELS[prayer];
}

function allWindows(schedules: readonly DaySchedule[]): Located[] {
  return schedules
    .flatMap((schedule) => PRAYERS.map((p) => ({ schedule, window: schedule.windows[p] })))
    .sort((a, b) => a.window.start.getTime() - b.window.start.getTime());
}

const within = (t: number, s: { start: Date; end: Date }) => s.start.getTime() <= t && t < s.end.getTime();

/** What the pill (and tray tooltip, and state.json) should show at `now`. Pure. */
export function getPillState(input: PillInput): PillState {
  const { now, schedules, settings, prayed, ramadan } = input;
  const t = now.getTime();
  const warnMs = settings.endWarningMinutes * 60_000;
  const windows = allWindows(schedules);
  const isPrayed = (l: Located) => prayed.has(prayerKey(l.schedule.date, l.window.prayer));

  const nextStart = (prayer?: Prayer) =>
    windows.find((l) => l.window.start.getTime() > t && (!prayer || l.window.prayer === prayer));

  const ramadanInfo = ramadan
    ? { suhoorEndsAt: nextStart("fajr")?.window.start, iftarAt: nextStart("maghrib")?.window.start }
    : undefined;
  const withRamadan = (s: PillState): PillState => (ramadanInfo ? { ...s, ramadan: ramadanInfo } : s);

  // 1. An open prayer that hasn't been ticked.
  const open = windows.find((l) => within(t, l.window));
  if (open && !isPrayed(open)) {
    const { schedule, window: w } = open;
    const base = { prayer: w.prayer, prayerDate: schedule.date, canTick: true };

    if (w.prayer === "isha") {
      const [t1, t2] = schedule.night.thirdEnds;
      const third: 1 | 2 | 3 = t < t1.getTime() ? 1 : t < t2.getTime() ? 2 : 3;
      if (third === 3) {
        return withRamadan({ ...base, mode: "open", countdownTo: w.end, label: STRINGS.ishaUntilFajr(formatCountdown(w.end.getTime() - t)) });
      }
      const segEnd = third === 1 ? t1 : t2;
      const left = segEnd.getTime() - t;
      if (left <= warnMs) {
        return withRamadan({ ...base, mode: "closing", countdownTo: segEnd, label: STRINGS.ishaThirdEndsIn(third, formatMinutes(left)) });
      }
      const label = third === 1 ? STRINGS.open("Isha", formatCountdown(left)) : STRINGS.ishaSecondThird(formatCountdown(left));
      return withRamadan({ ...base, mode: "open", countdownTo: segEnd, label });
    }

    const name = prayerName(w.prayer, schedule, settings);
    const left = w.end.getTime() - t;
    // Includes very short windows, which are amber from the moment they open.
    if (left <= warnMs) {
      return withRamadan({ ...base, mode: "closing", countdownTo: w.end, label: STRINGS.endsIn(name, formatMinutes(left)) });
    }
    return withRamadan({ ...base, mode: "open", countdownTo: w.end, label: STRINGS.open(name, formatCountdown(left)) });
  }

  // 2. A forbidden band.
  for (const s of schedules) {
    const band = s.forbidden.find((b) => within(t, b));
    if (band) {
      return withRamadan({ mode: "forbidden", forbidden: band.kind, countdownTo: band.end, canTick: false, label: STRINGS.forbidden(band.kind) });
    }
  }

  // 3. Tahajjud: the last third of the night, once Isha is ticked (or otherwise not open).
  for (const s of schedules) {
    if (s.tahajjud && within(t, s.tahajjud)) {
      const remaining = formatCountdown(s.tahajjud.end.getTime() - t);
      return withRamadan({
        mode: "tahajjud",
        countdownTo: s.tahajjud.end,
        canTick: false,
        label: ramadan ? STRINGS.tahajjudRamadan(remaining) : STRINGS.tahajjud(remaining),
      });
    }
  }

  // 4. Between prayers: count down to the next one.
  const next = nextStart();
  if (!next) {
    // Only possible if the caller passed too few days.
    return withRamadan({ mode: "neutral", canTick: false, label: "" });
  }
  const remaining = formatCountdown(next.window.start.getTime() - t);
  const p = next.window.prayer;
  let label = STRINGS.upcoming(prayerName(p, next.schedule, settings), remaining);
  if (ramadan && p === "maghrib") label = STRINGS.iftar(remaining);
  if (ramadan && p === "fajr") label = STRINGS.suhoorEnds(remaining);
  return withRamadan({
    mode: "neutral",
    prayer: p,
    prayerDate: next.schedule.date,
    countdownTo: next.window.start,
    canTick: false,
    label,
  });
}

/** When the pill next changes mode (useful for scheduling the next re-render). */
export function nextPillChange(now: Date, schedules: readonly DaySchedule[], settings: ReminderSettings): Date | undefined {
  const t = now.getTime();
  const moments: Date[] = [];
  for (const s of schedules) {
    for (const p of PRAYERS) {
      const w = s.windows[p];
      moments.push(w.start, w.end, addMinutes(w.end, -settings.endWarningMinutes));
    }
    moments.push(...s.night.thirdEnds.map((d) => addMinutes(d, -settings.endWarningMinutes)), ...s.night.thirdEnds);
    for (const b of s.forbidden) moments.push(b.start, b.end);
  }
  return moments.filter((d) => d.getTime() > t).sort((a, b) => a.getTime() - b.getTime())[0];
}
