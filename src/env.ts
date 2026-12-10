import { z } from "zod";

/**
 * Environment, checked once when the server starts. AUTH_SECRET signs the owner session
 * cookie. The database connection (NETLIFY_DB_URL) is provided by Netlify, and by
 * `netlify dev` locally; @netlify/database reports clearly if it is missing.
 */
const schema = z.object({
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success && process.env.NEXT_PHASE !== "phase-production-build") {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment:\n${problems}`);
}

export const env = parsed.success ? parsed.data : ({} as z.infer<typeof schema>);
