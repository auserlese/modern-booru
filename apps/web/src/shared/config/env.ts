import { z } from "zod";

const PREFIX = "VITE_";

/** A blank value counts as unset, so an empty line in `.env` turns the feature off. */
const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

/** Variables the app reads, keyed without the `VITE_` prefix. */
const envSchema = z.object({
  /** Where the API lives; the Vite dev proxy serves `/api` by default. */
  API_BASE_URL: z.string().min(1).default("/api"),
  /** PostHog project token and ingestion host; analytics stay off unless both are set. */
  PUBLIC_POSTHOG_PROJECT_TOKEN: optionalText,
  PUBLIC_POSTHOG_HOST: optionalText,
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

/**
 * Vite swaps each `import.meta.env.VITE_*` reference for its value at build time, so a variable must be written out
 * here, one by one. Spreading `import.meta.env` does not reliably carry them into a built SPA. The `satisfies`
 * makes a schema key without a line here a type error.
 */
const raw = {
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_PUBLIC_POSTHOG_PROJECT_TOKEN: import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN,
  VITE_PUBLIC_POSTHOG_HOST: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
} satisfies Record<`${typeof PREFIX}${keyof Env}`, unknown>;

export const env = parseEnv(raw);
