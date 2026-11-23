import { z } from "zod";

const csv = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );

const envSchema = z.object({
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  CORS_ORIGINS: csv,
  /** HMAC secret shared with imagor; signs every Rendition URL (ADR 0007). */
  IMAGOR_SECRET: z.string().min(16),
  /** Where the browser reaches imagor. A path keeps the browser on our origin (the web dev server proxies it). */
  IMAGOR_PUBLIC_BASE_URL: z.string().min(1).default("/img"),
  /** Sources whose media imagor must fetch through our origin route instead of the Source's CDN (ADR 0007). */
  MEDIA_ORIGIN_SOURCES: csv,
  /** Development and tests only: extra hosts (`host:port`) media may be fetched from, over plain http. Leave empty in production. */
  MEDIA_EXTRA_HOSTS: csv,
  /** Base URL, as imagor sees it, of the internal origin route. */
  MEDIA_ORIGIN_BASE_URL: z.string().min(1).default("http://host.docker.internal:3000/media/origin"),
  /** Safe mode is enforced for everyone until Accounts can turn it off. */
  SAFE_MODE_ENFORCED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  /** Overridable so integration tests and the fake upstream never touch the real site. */
  DANBOORU_BASE_URL: z.url().default("https://danbooru.donmai.us"),
  /** Multiplies every Source's rate limit. Leave at 1 against a real Source; raise it only for a local fake upstream. */
  UPSTREAM_RATE_SCALE: z.coerce.number().min(1).max(1000).default(1),
  UPSTREAM_USER_AGENT: z.string().min(1).default("Nocturne/0.1 (personal booru browser)"),
});

export type Env = z.infer<typeof envSchema>;

/** Validates the environment, failing with one line per bad variable. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (result.success) {
    return result.data;
  }

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
  );

  throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
}
