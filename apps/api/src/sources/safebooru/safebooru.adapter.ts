import { safebooruQuery } from "@unibooru/query";
import type { SourceInfo } from "@unibooru/schemas";

import { authResolver } from "../credentials";
import { DapiAdapter } from "../dapi/dapi.adapter";
import type { BucketConfig } from "../limits/token-bucket";
import type { UpstreamClient } from "../upstream-client";

export const SAFEBOORU_ORIGIN = "https://safebooru.org";

export function safebooruInfo(origin: string): SourceInfo {
  return {
    id: "safebooru",
    name: "Safebooru",
    siteUrl: origin,
    host: new URL(origin).host,
    // Works without a key; a Gelbooru 0.2 key (user ID and API key) is accepted for a better rate limit and tag limit.
    auth: "optional",
    userLabel: "User ID",
    hint: "Optional. Your user ID and API key are on your Safebooru account options page.",
    perk: "Safebooru works without a key. Adding one can raise your rate limit and tag limit.",
    capabilities: [],
    // DAPI reads posts, tags and comments. Writes exist only on the site.
    supports: ["comment_read", "similar"],
  };
}

/**
 * Safebooru publishes no rate limit. Opening a post costs its lookup and up to four tag lookups (the site takes one
 * tag name per request), so the bucket is a little wider than Gelbooru's: a burst of five, two per second after.
 */
export const SAFEBOORU_BUCKET: BucketConfig = { capacity: 5, refillPerSecond: 2 };

export function createSafebooruAdapter(client: UpstreamClient, origin: string) {
  const info = safebooruInfo(origin);

  return new DapiAdapter(
    {
      info,
      query: safebooruQuery,
      origin,
      safeTerms: "-rating:sensitive -rating:questionable -rating:explicit",
      // Gelbooru 0.2 answers tags in XML only; its help lists `json` for posts.
      tags: "xml",
      depthLimit: null,
      maxLimit: 100,
    },
    client,
    authResolver(info.name, info.auth, "gelbooru", null)
  );
}
