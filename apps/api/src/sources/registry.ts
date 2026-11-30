import type { SourceId } from "@unibooru/schemas";

import { upstreamIdOf } from "./upstream-id";

import type { SourceAdapter } from "./adapter";
import type { SourceCredential } from "./credentials";
import { DanbooruAdapter, DANBOORU_BUCKET } from "./danbooru/danbooru.adapter";
import { createE621Adapter, E621_BUCKET, E621_RATE_LIMITED } from "./e621/e621.adapter";
import { createKonachanAdapter } from "./konachan/konachan.adapter";
import { createSafebooruAdapter, SAFEBOORU_BUCKET } from "./safebooru/safebooru.adapter";
import { SourceError } from "./errors";
import { createGelbooruAdapter, GELBOORU_BUCKET } from "./gelbooru/gelbooru.adapter";
import type { RateLimiter } from "./limits/rate-limiter";
import type { BucketConfig } from "./limits/token-bucket";
import { createYandereAdapter, MOEBOORU_RATE_LIMITED, YANDERE_BUCKET } from "./yandere/yandere.adapter";
import { UpstreamClient, type UpstreamObserver } from "./upstream-client";

export type RegistryOptions = {
  limiter: RateLimiter;
  userAgent: string;
  /** Per-Source User-Agent where a site asks for its own (e621 wants one that names a contact). */
  userAgents?: Partial<Record<SourceId, string>>;
  /** Multiplies each bucket, for a local fake upstream. */
  rateScale?: number;
  /** The Source's own bucket times this is the most the server sends it in total, whoever asks. 0 or absent: no ceiling. */
  globalRateFactor?: number;
  baseUrls: Record<SourceId, string>;
  /** Server-level Credentials from the environment, used when a request brings none. */
  credentials?: Partial<Record<SourceId, SourceCredential>>;
  fetch?: typeof fetch;
  observer?: UpstreamObserver;
};

/** Typed by SourceId, so adding a Source to the shared enum fails to compile until it has an adapter. */
export type SourceRegistry = {
  get(id: SourceId): SourceAdapter;
  all(): SourceAdapter[];
  /** The operator put a key for this Source in the environment, so readers need none of their own. */
  hasServerKey(id: SourceId): boolean;
  /** `source@hash` of the host this Source's adapter really calls: what keeps one upstream's cached answers from another's. */
  upstreamId(id: SourceId): string;
  /** The request budget one reader's key gets on this Source, as the limiter enforces it. Background jobs pace themselves under it. */
  bucket(id: SourceId): BucketConfig;
};

const scaled = (bucket: BucketConfig, factor: number): BucketConfig => ({
  capacity: bucket.capacity * factor,
  refillPerSecond: bucket.refillPerSecond * factor,
});

export function createRegistry(options: RegistryOptions): SourceRegistry {
  const client = (
    source: SourceId,
    bucket: BucketConfig,
    extra: { rateLimitedStatuses?: readonly number[] } = {}
  ) =>
    new UpstreamClient({
      source,
      baseUrl: options.baseUrls[source],
      userAgent: options.userAgents?.[source] ?? options.userAgent,
      bucket: scaled(bucket, options.rateScale ?? 1),
      ...(options.globalRateFactor
        ? { ceiling: scaled(bucket, (options.rateScale ?? 1) * options.globalRateFactor) }
        : {}),
      limiter: options.limiter,
      ...extra,
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.observer ? { observer: options.observer } : {}),
    });

  const buckets: Record<SourceId, BucketConfig> = {
    danbooru: DANBOORU_BUCKET,
    gelbooru: GELBOORU_BUCKET,
    e621: E621_BUCKET,
    yandere: YANDERE_BUCKET,
    safebooru: SAFEBOORU_BUCKET,
    konachan: YANDERE_BUCKET,
  };

  const adapters: Record<SourceId, SourceAdapter> = {
    danbooru: new DanbooruAdapter(client("danbooru", buckets.danbooru)),
    gelbooru: createGelbooruAdapter(
      client("gelbooru", buckets.gelbooru),
      options.credentials?.gelbooru ?? null
    ),
    e621: createE621Adapter(
      client("e621", buckets.e621, { rateLimitedStatuses: E621_RATE_LIMITED }),
      options.credentials?.e621 ?? null
    ),
    yandere: createYandereAdapter(
      client("yandere", buckets.yandere, { rateLimitedStatuses: MOEBOORU_RATE_LIMITED }),
      options.credentials?.yandere ?? null,
      options.baseUrls.yandere
    ),
    safebooru: createSafebooruAdapter(client("safebooru", buckets.safebooru), options.baseUrls.safebooru),
    konachan: createKonachanAdapter(
      client("konachan", buckets.konachan, { rateLimitedStatuses: MOEBOORU_RATE_LIMITED }),
      options.credentials?.konachan ?? null,
      options.baseUrls.konachan
    ),
  };

  return {
    get(id) {
      const adapter = adapters[id];

      if (!adapter) {
        throw new SourceError("unknown_source", `Unknown source: ${id}`);
      }

      return adapter;
    },
    all: () => Object.values(adapters),
    hasServerKey: (id) => options.credentials?.[id] !== undefined,
    upstreamId: (id) => upstreamIdOf(id, options.baseUrls[id]),
    bucket: (id) => scaled(buckets[id], options.rateScale ?? 1),
  };
}
