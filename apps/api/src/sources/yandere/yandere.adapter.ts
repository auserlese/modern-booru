import type { SourceInfo } from "@nocturne/schemas";

import { authResolver, moebooruPasswordHash, type SourceCredential } from "../credentials";
import type { BucketConfig } from "../limits/token-bucket";
import { MoebooruAdapter } from "../moebooru/moebooru.adapter";
import type { UpstreamClient } from "../upstream-client";

export const YANDERE_ORIGIN = "https://yande.re";

export function yandereInfo(origin: string): SourceInfo {
  return {
    id: "yandere",
    name: "yande.re",
    siteUrl: origin,
    host: new URL(origin).host,
    auth: "optional",
    userLabel: "Login",
    hint: "Your yande.re login name and password; only a salted hash of the password is sent.",
    perk: "Posts and ratings your account may see, and your account's own blacklist.",
    capabilities: [],
    supports: ["favorite", "vote", "comment", "comment_read", "notes", "pools", "similar"],
  };
}

/** The help page documents no limit but a 421 "User throttled". One request per second after a burst of two stays well inside any throttle. */
export const YANDERE_BUCKET: BucketConfig = { capacity: 2, refillPerSecond: 1 };

/** Moebooru answers 421 when it throttles a user. */
export const MOEBOORU_RATE_LIMITED = [421];

/** The salt yande.re's API help gives for `password_hash`: SHA1 of this with the password in place. */
const YANDERE_SALT = "choujin-steiner--%PASSWORD%--";

export function yandereCredential(login: string, password: string): SourceCredential {
  return { kind: "moebooru", login, passwordHash: moebooruPasswordHash(YANDERE_SALT, password) };
}

export function createYandereAdapter(
  client: UpstreamClient,
  server: SourceCredential | null,
  origin: string
) {
  const info = yandereInfo(origin);

  return new MoebooruAdapter({ info, origin }, client, authResolver(info.name, info.auth, "moebooru", server));
}
