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

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
let localQueue: Promise<unknown> = Promise.resolve();
let singleSession: boolean | undefined;

/**
 * Runs a transaction. In production this is a normal Postgres transaction and the row lock
 * the actions take keeps two writers apart. The local Netlify dev database is PGlite, which
 * has one session shared by every connection, so two transactions at once would interleave
 * inside one BEGIN. Locally they are therefore run one after another.
 */
export function transact<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  if (singleSession === undefined) {
    try {
      const host = new URL(getDatabase().connectionString).hostname;
      singleSession = host === "localhost" || host === "127.0.0.1";
    } catch {
      singleSession = false;
    }
  }
  if (!singleSession) return db().transaction(work);
  const run = localQueue.then(
    () => db().transaction(work),
    () => db().transaction(work),
  );
  localQueue = run.catch(() => undefined);
  return run;
}

export { schema };
