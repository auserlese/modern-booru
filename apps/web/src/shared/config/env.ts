import { z } from "zod";

const PREFIX = "VITE_";

/** Variables the app reads, keyed without the `VITE_` prefix. */
const envSchema = z.object({
  /** Where the API lives; the Vite dev proxy serves `/api` by default. */
  API_BASE_URL: z.string().min(1).default("/api"),
});

export type Env = z.infer<typeof envSchema>;

function stripPrefix(source: Record<string, unknown>): Record<string, unknown> {
  const stripped: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(source)) {
    if (name.startsWith(PREFIX)) {
      stripped[name.slice(PREFIX.length)] = value;
    }
  }

  return stripped;
}

/** Validates the environment, failing with one line per bad variable. */
export function parseEnv(source: Record<string, unknown>): Env {
  const result = envSchema.safeParse(stripPrefix(source));

  if (result.success) {
    return result.data;
  }

  const problems = result.error.issues.map(
    (issue) => `  - ${PREFIX}${issue.path.join(".")}: ${issue.message}`
  );

  throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
}

export const env = parseEnv({ ...import.meta.env });
