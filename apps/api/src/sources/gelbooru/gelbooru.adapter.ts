import { gelbooruQuery } from "@unibooru/query";
import type { SourceInfo } from "@unibooru/schemas";

import { authResolver, type SourceCredential } from "../credentials";
import { DapiAdapter } from "../dapi/dapi.adapter";
import type { BucketConfig } from "../limits/token-bucket";
import type { UpstreamClient } from "../upstream-client";

export const GELBOORU_INFO: SourceInfo = {
  id: "gelbooru",
  name: "Gelbooru",
  siteUrl: "https://gelbooru.com",
  host: "gelbooru.com",
  auth: "required",
  userLabel: "User ID",
  hint: "Your user ID and API key are on your Gelbooru account options page.",
  perk: "Gelbooru asks for a key so it can throttle abuse; without one its API is not usable.",
  capabilities: [],
  // DAPI reads posts, tags, users and comments. Favorites and votes exist only on the site, not in the API.
  supports: ["comment_read", "similar"],
};

/** Gelbooru publishes no rate limit. One request per second sustained with a small burst is the conservative reading of "throttle abusive use". */
export const GELBOORU_BUCKET: BucketConfig = { capacity: 3, refillPerSecond: 1 };

export function createGelbooruAdapter(client: UpstreamClient, server: SourceCredential | null) {
  return new DapiAdapter(
    {
      info: GELBOORU_INFO,
      query: gelbooruQuery,
      origin: GELBOORU_INFO.siteUrl,
      // Safe covers general and sensitive, so it is "not questionable, not explicit".
      safeTerms: "-rating:questionable -rating:explicit",
      tags: "json",
      // The API errors when `limit` times `pid` passes 20 000.
      depthLimit: 20_000,
      maxLimit: 100,
    },
    client,
    authResolver("Gelbooru", GELBOORU_INFO.auth, "gelbooru", server)
  );
}
