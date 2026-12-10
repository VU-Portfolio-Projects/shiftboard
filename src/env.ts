import { z } from "zod";

/**
 * Environment, checked once at startup. NETLIFY_DB_URL is set by Netlify (and by
 * `netlify dev` locally); AUTH_SECRET signs the owner session cookie.
 */
const schema = z.object({
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  NETLIFY_DB_URL: z.string().min(1, "NETLIFY_DB_URL is missing: run through `netlify dev`"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success && process.env.NEXT_PHASE !== "phase-production-build") {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
  throw new Error(`Invalid environment:\n${problems}`);
}

export const env = parsed.success ? parsed.data : ({} as z.infer<typeof schema>);
