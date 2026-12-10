import "server-only";
import { io } from "next/cache";
import { currentWeekStart, todayLocal } from "@/lib/dates";

/**
 * The current date is different for every request, so it must never be baked into the
 * prerendered shell. `await io()` tells Next.js that before the clock is read.
 */
export async function clock(): Promise<{ today: string; thisWeek: string }> {
  await io();
  return { today: todayLocal(), thisWeek: currentWeekStart() };
}
