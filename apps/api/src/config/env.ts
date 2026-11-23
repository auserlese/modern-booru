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

const base64Key = z.string().refine((value) => Buffer.from(value, "base64").length === 32, {
  message: "must be 32 bytes in base64 (openssl rand -base64 32)",
});

const flag = (fallback: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(fallback)
    .transform((value) => value === "true");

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
  /** Forces Safe mode for everyone, Accounts included. Off by default: an adult-confirmed Account may turn Safe mode off. */
  SAFE_MODE_LOCKED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Signs and encrypts Better Auth's tokens (ADR 0004). Generate with `openssl rand -base64 32`. */
  AUTH_SECRET: z.string().min(32),
  /** The API as the browser reaches it, scheme and path included. Emails link here, and an https URL makes cookies Secure. */
  AUTH_PUBLIC_URL: z.url().default("http://localhost:5173/api"),
  /** Better Auth's own per-IP limits on sign-in, sign-up and recovery. Behind a proxy set AUTH_IP_HEADER too. */
  AUTH_RATE_LIMIT: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  /** The header the trusted proxy sets to the client address (for example `x-forwarded-for`). */
  AUTH_IP_HEADER: z.string().min(1).default("x-forwarded-for"),
  /** Outgoing mail (verification, recovery). Mailpit in development; any SMTP server in production. */
  SMTP_URL: z.string().min(1).default("smtp://localhost:1025"),
  MAIL_FROM: z.string().min(3).default("Nocturne <no-reply@nocturne.local>"),
  /** How long an ephemeral Credential (the key a visitor types in and chooses not to save) lives without being used. Every use starts the clock again. */
  CREDENTIAL_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(3600),
  /** AES-256-GCM master key for saved Credentials (ADR 0005). Without it nobody can choose "Remember on this account". Generate with `openssl rand -base64 32`. */
  CREDENTIAL_MASTER_KEY: base64Key.optional(),
  /** Which version the key above is. Raise it with each rotation; rows keep the version that sealed them. */
  CREDENTIAL_MASTER_KEY_VERSION: z.coerce.number().int().min(1).max(32_000).default(1),
  /** Older keys still needed to open rows not yet rotated, as `version:base64` pairs separated by commas. */
  CREDENTIAL_PREVIOUS_KEYS: csv.pipe(
    z.array(z.string().regex(/^\d+:[A-Za-z0-9+/=]+$/, "must look like 1:base64key"))
  ),
  /** Run the write-back worker inside the API process. Turn it off when `pnpm --filter @nocturne/api worker` runs separately. */
  WRITEBACK_WORKER: flag("true"),
  /** Pushes to a Source before a Favorite or Vote is marked failed (dead-lettered). */
  WRITEBACK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(6),
  /** First retry delay; each retry doubles it. */
  WRITEBACK_BACKOFF_MS: z.coerce.number().int().min(1).default(5000),
  /** Run the Follow poller (scheduler and worker) inside the API process. Turn it off when `pnpm --filter @nocturne/api worker` runs separately. */
  FOLLOW_WORKER: flag("true"),
  /** How often each followed search is read from its Source, give or take a tenth. */
  FOLLOW_POLL_INTERVAL_SECONDS: z.coerce.number().int().min(10).default(900),
  /** How often the scheduler looks for searches that are due. */
  FOLLOW_TICK_SECONDS: z.coerce.number().int().min(1).default(60),
  /** First retry delay after a failed poll; each retry doubles it, up to the poll interval. */
  FOLLOW_BACKOFF_SECONDS: z.coerce.number().int().min(1).default(60),
  /** Failed polls in a row before the search shows as failed. It keeps being retried. */
  FOLLOW_FAILED_AFTER: z.coerce.number().int().min(1).default(3),
  /** Posts kept per followed search. Older ones drop out of the Following tab. */
  FOLLOW_FEED_KEEP: z.coerce.number().int().min(20).max(2000).default(200),
  /** Turns on `POST /test/follows/poll`, which polls everything now. Refused when NODE_ENV is production. */
  FOLLOW_TEST_ENDPOINT: flag("false"),
  /** Overridable so integration tests and the fake upstream never touch the real site. */
  DANBOORU_BASE_URL: z.url().default("https://danbooru.donmai.us"),
  GELBOORU_BASE_URL: z.url().default("https://gelbooru.com"),
  /** Server-level Gelbooru key (the account options page shows both). Used when a request brings no Credential of its own. */
  GELBOORU_USER_ID: z.string().min(1).optional(),
  GELBOORU_API_KEY: z.string().min(1).optional(),
  E621_BASE_URL: z.url().default("https://e621.net"),
  /** e621 asks every client for a User-Agent that names the project and a contact, like `Nocturne/0.1 (by yourname on e621)`. Defaults to UPSTREAM_USER_AGENT. */
  E621_USER_AGENT: z.string().min(1).optional(),
  /** Server-level e621 login and API key (HTTP Basic). Used when a request brings no Credential of its own. */
  E621_LOGIN: z.string().min(1).optional(),
  E621_API_KEY: z.string().min(1).optional(),
  YANDERE_BASE_URL: z.url().default("https://yande.re"),
  /** Server-level yande.re login and password. Only the salted SHA1 the API wants is kept and sent. */
  YANDERE_LOGIN: z.string().min(1).optional(),
  YANDERE_PASSWORD: z.string().min(1).optional(),
  /** konachan.net is the safe site. Set https://konachan.com to read the explicit one. */
  KONACHAN_BASE_URL: z.url().default("https://konachan.net"),
  /** Server-level Konachan login and password. Only the salted SHA1 the API wants is kept and sent. */
  KONACHAN_LOGIN: z.string().min(1).optional(),
  KONACHAN_PASSWORD: z.string().min(1).optional(),
  SAFEBOORU_BASE_URL: z.url().default("https://safebooru.org"),
  /** Multiplies every Source's rate limit. Leave at 1 against a real Source; raise it only for a local fake upstream. */
  UPSTREAM_RATE_SCALE: z.coerce.number().min(1).max(1000).default(1),
  /** How long a Collection item's snapshot is trusted before a listing re-reads the Post from its Source (and marks it gone on a 404). */
  COLLECTION_SNAPSHOT_TTL_SECONDS: z.coerce.number().int().min(0).default(86_400),
  /** Turns on SauceNAO as a reverse image search provider for every Source. Absent means only Danbooru's own IQDB answers. */
  SAUCENAO_API_KEY: z.string().min(1).optional(),
  SAUCENAO_BASE_URL: z.url().default("https://saucenao.com"),
  UPSTREAM_USER_AGENT: z.string().min(1).default("Nocturne/0.1 (personal booru browser)"),
});

export type Env = z.infer<typeof envSchema>;

/** Validates the environment, failing with one line per bad variable. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);

  if (result.success) {
    if (result.data.FOLLOW_TEST_ENDPOINT && source.NODE_ENV === "production") {
      throw new Error("Invalid environment variables:\n  - FOLLOW_TEST_ENDPOINT: must be off in production");
    }

    return result.data;
  }

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
  );

  throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
}
