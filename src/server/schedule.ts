import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { scheduleTag } from "@/lib/result";
import { loadStaffScheduleUncached, type StaffSchedule } from "./data";

/**
 * A staff link is read far more often than a week is published, so the whole schedule is
 * cached and tagged by business. Publishing, approving a swap or removing staff calls
 * revalidateTag with that tag. `fromWeek` is an argument so the cache key rolls over each Monday.
 */
export async function getStaffSchedule(linkToken: string, fromWeek: string): Promise<StaffSchedule | null> {
  "use cache";
  cacheLife("hours");
  const schedule = await loadStaffScheduleUncached(linkToken, fromWeek);
  cacheTag(schedule ? scheduleTag(schedule.business.id) : "schedule:none");
  return schedule;
}
