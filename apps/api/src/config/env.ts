import { z } from "zod";
import { DATA_UNIT, inBytes } from "../platform/bytes";
import { inMilliseconds, inSeconds, TIME_UNIT } from "../platform/duration";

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

const positiveInt = (fallback: number, min = 1) => z.coerce.number().int().min(min).default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** The lowest level that is written. `debug` adds one line per Source call; `silent` writes nothing. */
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /** `auto` is pretty colored lines in a terminal outside production and JSON everywhere else. `pretty` needs the dev dependency pino-pretty and is refused in production. */
  LOG_FORMAT: z.enum(["auto", "json", "pretty"]).default("auto"),
  /** A request that takes longer than this is logged at warn as slow. 0 turns it off. */
  SLOW_REQUEST_MS: positiveInt(inMilliseconds(1, TIME_UNIT.SECOND), 0),
  /** Which hops' X-Forwarded-For is believed for `request.ip` and the logs: `false`, `true`, a hop count or a comma separated CIDR list (nginx's address in the compose network). */
  TRUST_PROXY: z.string().default("false"),
  /** Largest request body, in bytes. nginx allows 5 MB on /api; the API itself needs far less. */
  BODY_LIMIT_BYTES: positiveInt(inBytes(1, DATA_UNIT.MEBIBYTE), inBytes(1, DATA_UNIT.KIBIBYTE)),
  /** A request that has not answered after this long gets a 503. Media streams and downloads are exempt. 0 turns it off. */
  REQUEST_TIMEOUT_MS: positiveInt(inMilliseconds(30, TIME_UNIT.SECOND), 0),
  /** After SIGTERM the API stops listening and lets requests finish; whatever is still running after this many seconds is cut and the process exits 1. */
  SHUTDOWN_TIMEOUT_SECONDS: positiveInt(25),
  /** Requests per minute and client address that any route without its own limit may make. 0 turns it off. */
  GLOBAL_RATE_LIMIT_PER_MINUTE: positiveInt(1200, 0),
  /** Serves /openapi.json. Defaults to on outside production. */
  OPENAPI_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  /** Bearer token for GET /metrics. Without it /metrics answers 404 (metrics off). At least 16 characters. */
  METRICS_TOKEN: z.string().min(16).optional(),
  /** Where the API reaches imagor's health route (for example http://imagor:8000/healthcheck). Without it /health/ready does not check imagor. */
  IMAGOR_HEALTH_URL: z.url().optional(),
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
  MAIL_FROM: z.string().min(3).default("Unibooru <no-reply@unibooru.local>"),
  /** How long an ephemeral Credential (the key a visitor types in and chooses not to save) lives without being used. Every use starts the clock again. */
  CREDENTIAL_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(inSeconds(1, TIME_UNIT.MINUTE))
    .max(inSeconds(1, TIME_UNIT.DAY))
    .default(inSeconds(1, TIME_UNIT.HOUR)),
  /** AES-256-GCM master key for saved Credentials (ADR 0005). Without it nobody can choose "Remember on this account". Generate with `openssl rand -base64 32`. */
  CREDENTIAL_MASTER_KEY: base64Key.optional(),
  /** Which version the key above is. Raise it with each rotation; rows keep the version that sealed them. */
  CREDENTIAL_MASTER_KEY_VERSION: z.coerce.number().int().min(1).max(32_000).default(1),
  /** Older keys still needed to open rows not yet rotated, as `version:base64` pairs separated by commas. */
  CREDENTIAL_PREVIOUS_KEYS: csv.pipe(
    z.array(z.string().regex(/^\d+:[A-Za-z0-9+/=]+$/, "must look like 1:base64key"))
  ),
  /** Run the write-back worker inside the API process. Turn it off when `pnpm --filter @unibooru/api worker` runs separately. */
  WRITEBACK_WORKER: flag("true"),
  /** Pushes to a Source before a Favorite or Vote is marked failed (dead-lettered). */
  WRITEBACK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(6),
  /** First retry delay; each retry doubles it. */
  WRITEBACK_BACKOFF_MS: z.coerce.number().int().min(1).default(inMilliseconds(5, TIME_UNIT.SECOND)),
  /** Run the Follow poller (scheduler and worker) inside the API process. Turn it off when `pnpm --filter @unibooru/api worker` runs separately. */
  FOLLOW_WORKER: flag("true"),
  /** Run the history import (scheduler and worker) inside the API process. Turn it off when `pnpm --filter @unibooru/api worker` runs separately. */
  HISTORY_WORKER: flag("true"),
  /** Run the Catalog refresh (scheduler and worker) inside the API process. Turn it off when `pnpm --filter @unibooru/api worker` runs separately. */
  CATALOG_WORKER: flag("true"),
  /** Pages one burst of a paced Catalog refresh reads before it pauses. Unset: the Source's own pacing (Gelbooru: 500). */
  CATALOG_SWEEP_PAGES_PER_BURST: z.coerce.number().int().min(1).optional(),
  /** Pause between bursts of a paced Catalog refresh, give or take its jitter. Unset: the Source's own pacing (Gelbooru: one hour). */
  CATALOG_SWEEP_PAUSE_SECONDS: z.coerce.number().int().min(0).optional(),
  /** How often each followed search is read from its Source, give or take a tenth. */
  FOLLOW_POLL_INTERVAL_SECONDS: z.coerce.number().int().min(10).default(inSeconds(15, TIME_UNIT.MINUTE)),
  /** How often the scheduler looks for searches that are due. */
  FOLLOW_TICK_SECONDS: z.coerce.number().int().min(1).default(inSeconds(1, TIME_UNIT.MINUTE)),
  /** First retry delay after a failed poll; each retry doubles it, up to the poll interval. */
  FOLLOW_BACKOFF_SECONDS: z.coerce.number().int().min(1).default(inSeconds(1, TIME_UNIT.MINUTE)),
  /** Failed polls in a row before the search shows as failed. It keeps being retried. */
  FOLLOW_FAILED_AFTER: z.coerce.number().int().min(1).default(3),
  /** Posts kept per followed search. Older ones drop out of the Following tab. */
  FOLLOW_FEED_KEEP: z.coerce.number().int().min(20).max(2000).default(200),
  /** Turns on `POST /test/follows/poll`, which polls everything now. Refused when NODE_ENV is production. */
  FOLLOW_TEST_ENDPOINT: flag("false"),
  /** Smoke tests only: lets a production start point at a plain-http fake upstream (extra media hosts, http base URLs, a scaled rate limit). Never set it on a real deployment. */
  ALLOW_FAKE_UPSTREAM: flag("false"),
  /** Per-Source ceiling over every per-Credential bucket together: the Source's own budget times this factor is all this server sends it, however many readers bring a key. 0 turns the ceiling off. For e621, whose 2 requests per second limit is per address, use 1. */
  SOURCE_GLOBAL_RATE_FACTOR: z.coerce.number().min(0).max(100).default(2),
  /** How long past its TTL a cached upstream answer is still served while a refresh runs behind the reader (and while the Source is failing). 0 turns it off. */
  UPSTREAM_CACHE_STALE_SECONDS: z.coerce
    .number()
    .int()
    .min(0)
    .max(inSeconds(1, TIME_UNIT.DAY))
    .default(inSeconds(10, TIME_UNIT.MINUTE)),
  /** How long a "no such post, tag or pool" answer is remembered, so a dead link does not reach the Source on every view. 0 turns it off. */
  UPSTREAM_NEGATIVE_TTL_SECONDS: z.coerce.number().int().min(0).max(inSeconds(1, TIME_UNIT.HOUR)).default(30),
  /** Overridable so integration tests and the fake upstream never touch the real site. */
  DANBOORU_BASE_URL: z.url().default("https://danbooru.donmai.us"),
  GELBOORU_BASE_URL: z.url().default("https://gelbooru.com"),
  /** Server-level Gelbooru key (the account options page shows both). Used when a request brings no Credential of its own. */
  GELBOORU_USER_ID: z.string().min(1).optional(),
  GELBOORU_API_KEY: z.string().min(1).optional(),
  E621_BASE_URL: z.url().default("https://e621.net"),
  /** e621 asks every client for a User-Agent that names the project and a contact, like `Unibooru/0.1 (by yourname on e621)`. Defaults to UPSTREAM_USER_AGENT. */
  E621_USER_AGENT: z.string().min(1).optional(),
  /** Danbooru asks clients to name the app and a contact. Defaults to UPSTREAM_USER_AGENT. */
  DANBOORU_USER_AGENT: z.string().min(1).optional(),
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
  COLLECTION_SNAPSHOT_TTL_SECONDS: z.coerce.number().int().min(0).default(inSeconds(1, TIME_UNIT.DAY)),
  /** Turns on SauceNAO as a reverse image search provider for every Source. Absent means only Danbooru's own IQDB answers. */
  SAUCENAO_API_KEY: z.string().min(1).optional(),
  SAUCENAO_BASE_URL: z.url().default("https://saucenao.com"),
  UPSTREAM_USER_AGENT: z.string().min(1).default("Unibooru/0.1 (personal booru browser)"),
  /** The S3 API that keeps video storyboards (SeaweedFS in the compose files). Without it there are no storyboards and the player keeps its live preview. */
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  /** Created on first use when missing. imagor's S3 loader reads the same bucket (S3_LOADER_BUCKET). */
  S3_BUCKET: z.string().min(3).default("unibooru"),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  /** `bucket` as the first path segment instead of a subdomain; SeaweedFS and MinIO want it. */
  S3_FORCE_PATH_STYLE: flag("true"),
  /** Run the storyboard builder inside the API process. Turn it off when `pnpm --filter @unibooru/api worker` runs separately. */
  STORYBOARD_WORKER: flag("true"),
  /** Videos larger than this get no storyboard (the whole file is downloaded and decoded once). */
  STORYBOARD_MAX_BYTES: positiveInt(inBytes(256, DATA_UNIT.MEBIBYTE)),
  FFMPEG_PATH: z.string().min(1).default("ffmpeg"),
  FFPROBE_PATH: z.string().min(1).default("ffprobe"),
});

export type Env = z.infer<typeof envSchema>;

/** What the example files and the dev compose ship; a production start with any of them would run on a public secret. */
const PLACEHOLDER = /dev-only|change-?me|unibooru-dev|example\.com\/replace/i;

const baseUrlNames = [
  "DANBOORU_BASE_URL",
  "GELBOORU_BASE_URL",
  "E621_BASE_URL",
  "YANDERE_BASE_URL",
  "KONACHAN_BASE_URL",
  "SAFEBOORU_BASE_URL",
] as const;

/** Extra rules for NODE_ENV=production: no development defaults, no plain-http public URL, no test switches. */
function productionProblems(env: Env): string[] {
  const problems: string[] = [];
  const secret = (name: string, value: string | undefined) => {
    if (!value || PLACEHOLDER.test(value)) {
      problems.push(`${name}: must be a generated secret in production (node scripts/gen-secrets.mjs)`);
    }
  };

  secret("AUTH_SECRET", env.AUTH_SECRET);
  secret("IMAGOR_SECRET", env.IMAGOR_SECRET);
  secret("DATABASE_URL", env.DATABASE_URL);

  if (env.S3_ENDPOINT) {
    secret("S3_SECRET_ACCESS_KEY", env.S3_SECRET_ACCESS_KEY);
  }

  if (!env.AUTH_PUBLIC_URL.startsWith("https://")) {
    problems.push("AUTH_PUBLIC_URL: must be the https URL people open (cookies are Secure)");
  }

  if (/^smtp:\/\/(localhost|127\.0\.0\.1):1025/.test(env.SMTP_URL)) {
    problems.push("SMTP_URL: still the development Mailpit; set the real SMTP server");
  }

  if (/@unibooru\.local/.test(env.MAIL_FROM)) {
    problems.push("MAIL_FROM: still the development sender; set an address your SMTP server may send from");
  }

  if (!env.ALLOW_FAKE_UPSTREAM) {
    if (/localhost|127\.0\.0\.1|\.local$/.test(new URL(env.AUTH_PUBLIC_URL).hostname)) {
      problems.push("AUTH_PUBLIC_URL: must be the public address, not localhost");
    }

    if (env.MEDIA_EXTRA_HOSTS.length > 0) {
      problems.push("MEDIA_EXTRA_HOSTS: development only (it allows plain-http media hosts)");
    }

    if (env.UPSTREAM_RATE_SCALE !== 1) {
      problems.push("UPSTREAM_RATE_SCALE: must stay 1 against real Sources");
    }

    for (const name of baseUrlNames) {
      if (!env[name].startsWith("https://")) {
        problems.push(`${name}: must be an https URL`);
      }
    }
  }

  return problems;
}

/** Validates the environment, failing with one line per bad variable. Empty values count as unset. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // `NAME=` in an env file or a compose `${NAME:-}` means "not set", so optional keys and defaults still apply.
  const result = envSchema.safeParse(
    Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""))
  );

  if (result.success) {
    const problems = source.NODE_ENV === "production" ? productionProblems(result.data) : [];

    if (result.data.LOG_FORMAT === "pretty" && source.NODE_ENV === "production") {
      problems.push("LOG_FORMAT: pretty is for development; production logs are JSON");
    }

    if (result.data.S3_ENDPOINT && (!result.data.S3_ACCESS_KEY_ID || !result.data.S3_SECRET_ACCESS_KEY)) {
      problems.push("S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY: both are required when S3_ENDPOINT is set");
    }

    if (result.data.FOLLOW_TEST_ENDPOINT && source.NODE_ENV === "production") {
      problems.push("FOLLOW_TEST_ENDPOINT: must be off in production");
    }

    if (problems.length > 0) {
      throw new Error(`Invalid environment variables:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    }

    return result.data;
  }

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
  );

  throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
}
