import type { SourceId } from "@nocturne/schemas";

import type { SourceAdapter } from "./adapter";
import { DanbooruAdapter, DANBOORU_BUCKET } from "./danbooru/danbooru.adapter";
import { SourceError } from "./errors";
import type { RateLimiter } from "./limits/rate-limiter";
import { UpstreamClient } from "./upstream-client";

export type RegistryOptions = {
  limiter: RateLimiter;
  userAgent: string;
  /** Multiplies each bucket, for a local fake upstream. */
  rateScale?: number;
  baseUrls: { danbooru: string };
  fetch?: typeof fetch;
};

/** Typed by SourceId, so adding a Source to the shared enum fails to compile until it has an adapter. */
export type SourceRegistry = {
  get(id: SourceId): SourceAdapter;
  all(): SourceAdapter[];
};

export function createRegistry(options: RegistryOptions): SourceRegistry {
  const client = (source: SourceId, baseUrl: string, bucket = DANBOORU_BUCKET) =>
    new UpstreamClient({
      source,
      baseUrl,
      userAgent: options.userAgent,
      bucket: {
        capacity: bucket.capacity * (options.rateScale ?? 1),
        refillPerSecond: bucket.refillPerSecond * (options.rateScale ?? 1),
      },
      limiter: options.limiter,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });

  const adapters: Record<SourceId, SourceAdapter> = {
    danbooru: new DanbooruAdapter(client("danbooru", options.baseUrls.danbooru, DANBOORU_BUCKET)),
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
  };
}
