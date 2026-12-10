import { getDatabase } from "@netlify/database";
import type { Config } from "@netlify/functions";

/**
 * Nightly tidy-up. Every demo visitor gets a private copy of the seeded pharmacy; copies
 * older than 36 hours are deleted (owner sessions last 24). The template itself is never
 * touched, and foreign keys cascade to staff, shifts, assignments, weeks and swaps.
 */
const clearOldDemos = async () => {
  const { sql } = getDatabase();
  const gone = await sql`
    DELETE FROM businesses
    WHERE is_template = false AND created_at < now() - interval '36 hours'
    RETURNING id
  `;
  console.log(`clear-old-demos: removed ${gone.length} demo copies`);
  return new Response(JSON.stringify({ removed: gone.length }), { headers: { "content-type": "application/json" } });
};

export default clearOldDemos;

// 20:30 UTC is 02:00 in India.
export const config: Config = { schedule: "30 20 * * *" };
