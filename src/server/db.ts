import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../db/schema";
import { env } from "../env";

export type Db = NodePgDatabase<typeof schema>;

let cached: Db | undefined;

/**
 * One small connection pool and Drizzle client per server instance, on DATABASE_URL
 * (Neon's pooled URL in production, the local Docker Postgres in development and tests).
 * attachDatabasePool lets Vercel's Fluid Compute close idle connections before an
 * instance is suspended. Created on first use, so the build never opens a connection.
 */
export function db(): Db {
  if (cached) return cached;
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 5, idleTimeoutMillis: 5_000 });
  attachDatabasePool(pool);
  cached = drizzle({ client: pool, schema });
  return cached;
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs a Postgres transaction. The actions lock their business row first
 * (SELECT ... FOR UPDATE), which keeps two concurrent writers to one board apart.
 */
export function transact<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db().transaction(work);
}

export { schema };
