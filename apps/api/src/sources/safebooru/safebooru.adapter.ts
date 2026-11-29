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
    auth: "none",
    userLabel: null,
    hint: "",
    perk: "",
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
      safeTerms: "-rating:questionable -rating:explicit",
      // Gelbooru 0.2 answers tags in XML only; its help lists `json` for posts.
      tags: "xml",
      depthLimit: null,
      maxLimit: 100,
    },
    client,
    authResolver(info.name, info.auth, "gelbooru", null)
  );
}
