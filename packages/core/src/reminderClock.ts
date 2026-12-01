import type { ReminderEvent, ReminderSettings } from "./reminders";
import { getReminderActions } from "./reminders";
import type { DaySchedule } from "./schedule";

/** Whether the PC is locked and/or asleep (reported by the OS shell). */
export interface SessionStatus {
  locked: boolean;
  asleep: boolean;
}

/**
 * If the clock seems to have gone back by more than this, treat it as a clock/time-zone change
 * (start counting from the new time) rather than a late, out-of-order check (ignore it).
 */
export const CLOCK_JUMP_BACK_MS = 60_000;

/**
 * Remembers when reminders were last checked and whether the PC is locked/asleep, and turns
 * each check into "what to play now" using getReminderActions. Pure: no timers or I/O.
 *
 * - First check after starting: plays nothing (nothing before startup is ever replayed).
 * - While locked or asleep: plays nothing.
 * - After unlock or wake: the first check plays nothing; the correct state shows silently.
 * - Checks may arrive late or out of order: one at or before the last check plays nothing.
 */
export class ReminderClock {
  private lastCheckedAt: Date | null = null;
  private session: SessionStatus = { locked: false, asleep: false };

  get quiet(): boolean {
    return this.session.locked || this.session.asleep;
  }

  setSession(status: SessionStatus): void {
    const changed = status.locked !== this.session.locked || status.asleep !== this.session.asleep;
    this.session = { locked: status.locked, asleep: status.asleep };
    // Forget the last check: whatever came due while locked/asleep must never play afterwards.
    if (changed) this.lastCheckedAt = null;
  }

  check(input: {
    now: Date;
    schedules: readonly DaySchedule[];
    settings: ReminderSettings;
    prayed: ReadonlySet<string>;
  }): ReminderEvent[] {
    const { now } = input;
    const last = this.lastCheckedAt;
    if (last && now.getTime() <= last.getTime()) {
      if (last.getTime() - now.getTime() > CLOCK_JUMP_BACK_MS) this.lastCheckedAt = now;
      return [];
    }
    const due = getReminderActions({ ...input, lastCheckedAt: last, isLocked: this.quiet });
    this.lastCheckedAt = this.quiet ? null : now;
    return due;
  }
}
