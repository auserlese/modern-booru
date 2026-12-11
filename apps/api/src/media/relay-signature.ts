import { createHmac, timingSafeEqual } from "node:crypto";

import type { SourceId } from "@unibooru/schemas";

/**
 * The relay serves a file of a Source whose CDN refuses browsers (Gelbooru) without asking the Source anything: the
 * address itself carries the upstream URL and a signature only the API can make, over the Source and that exact URL.
 * So it is no open proxy, and a grid of tiles costs no API call per file. The key is AUTH_SECRET under a `relay`
 * label, which keeps it apart from every other use of that secret.
 */
export function signRelay(secret: string, source: SourceId, url: string): string {
  return createHmac("sha256", secret).update(`relay\n${source}\n${url}`).digest("base64url");
}

export function verifyRelay(secret: string, source: SourceId, url: string, sig: string): boolean {
  const expected = Buffer.from(signRelay(secret, source, url));
  const given = Buffer.from(sig);

  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The upstream URL as one path segment, so the address has no query string and no `//` for a proxy to merge. */
export function encodeTarget(url: string): string {
  return Buffer.from(url, "utf8").toString("base64url");
}

export function decodeTarget(target: string): string | null {
  return /^[A-Za-z0-9_-]+$/.test(target) ? Buffer.from(target, "base64url").toString("utf8") : null;
}

/** The path under the relay base: `<source>/<signature>/<target>`. */
export function relayPath(secret: string, source: SourceId, url: string): string {
  return `${source}/${signRelay(secret, source, url)}/${encodeTarget(url)}`;
}
