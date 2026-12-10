import { z } from "zod";

/**
 * Environment, checked once when the server starts. AUTH_SECRET signs the owner session
 * cookie. DATABASE_URL is Postgres: Neon (set on Vercel by the Neon integration) in
 * production, the local Docker database in development and local tests.
 */
const schema = z.object({
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a postgres:// connection string"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success && process.env.NEXT_PHASE !== "phase-production-build") {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment:\n${problems}`);
}

export const env = parsed.success ? parsed.data : ({} as z.infer<typeof schema>);
