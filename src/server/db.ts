import "server-only";
import { getDatabase } from "@netlify/database";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../../db/schema";

export type Db = NodePgDatabase<typeof schema>;

let cached: Db | undefined;

/**
 * One Drizzle client per server instance, on the pool Netlify Database hands us.
 * Netlify picks the driver: node-postgres locally, Neon's WebSocket pool when deployed.
 * Both support transactions, and Drizzle's query API is the same for both.
 */
export function db(): Db {
  if (cached) return cached;
  const connection = getDatabase();
  cached =
    connection.driver === "serverless"
      ? (drizzleNeon({ client: connection.pool, schema }) as unknown as Db)
      : drizzlePg({ client: connection.pool, schema });
  return cached;
}

export { schema };
