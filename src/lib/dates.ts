import { weekStartOf } from "./rules";

/** Today's date where the shop is. The demo business is in India, so IST (UTC+5:30, no DST). */
export function todayLocal(now: number = Date.now()): string {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export function currentWeekStart(now?: number): string {
  return weekStartOf(todayLocal(now));
}
