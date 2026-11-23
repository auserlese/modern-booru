import type { SourceInfo } from "@nocturne/schemas";

import { authResolver, moebooruPasswordHash, type SourceCredential } from "../credentials";
import { MoebooruAdapter } from "../moebooru/moebooru.adapter";
import type { UpstreamClient } from "../upstream-client";

/** konachan.net is the safe-for-work site. konachan.com is the explicit one; point KONACHAN_BASE_URL there to read it. */
export const KONACHAN_ORIGIN = "https://konachan.net";

export function konachanInfo(origin: string): SourceInfo {
  return {
    id: "konachan",
    name: "Konachan",
    siteUrl: origin,
    host: new URL(origin).host,
    auth: "optional",
    userLabel: "Login",
    hint: "Your Konachan login name and password; only a salted hash of the password is sent.",
    perk: "Posts and ratings your account may see, and your account's own blacklist.",
    capabilities: [],
    supports: ["favorite", "vote", "comment", "comment_read", "notes", "pools", "similar"],
  };
}

/** The salt Konachan's API help gives for `password_hash`: SHA1 of this with the password in place. */
const KONACHAN_SALT = "So-I-Heard-You-Like-Mupkids-?--%PASSWORD%--";

export function konachanCredential(login: string, password: string): SourceCredential {
  return { kind: "moebooru", login, passwordHash: moebooruPasswordHash(KONACHAN_SALT, password) };
}

export function createKonachanAdapter(
  client: UpstreamClient,
  server: SourceCredential | null,
  origin: string
) {
  const info = konachanInfo(origin);

  return new MoebooruAdapter({ info, origin }, client, authResolver(info.name, info.auth, "moebooru", server));
}
