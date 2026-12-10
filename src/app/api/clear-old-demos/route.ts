import { handleSchedule } from "@vercel/schedules";
import { sql } from "drizzle-orm";
import { db } from "@/server/db";

/**
 * Nightly tidy-up, run by the `clear-old-demos` Vercel schedule in vercel.json (02:00 India time).
 * The function has the schedule/v1beta trigger, so only Vercel's scheduler can invoke it.
 *
 * Every demo visitor gets a private copy of the seeded pharmacy; copies older than 36 hours are
 * deleted (owner sessions last 24). The template itself is never touched, and foreign keys
 * cascade to staff, shifts, assignments, weeks and swaps. Running it twice is harmless.
 */
export const POST = handleSchedule(async (metadata) => {
  const gone = await db().execute(sql`
    DELETE FROM businesses
    WHERE is_template = false AND created_at < now() - interval '36 hours'
    RETURNING id
  `);
  console.log(`clear-old-demos: removed ${gone.rowCount ?? 0} demo copies (run ${metadata.executionId})`);
});
