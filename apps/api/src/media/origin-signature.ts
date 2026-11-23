import { createHmac, timingSafeEqual } from "node:crypto";

import type { SourceId } from "@nocturne/schemas";

/**
 * The origin route lets imagor load a Source's originals through us (ADR 0007). It is not an open proxy
 * because every URL it will fetch carries a signature only the API can make, over the Source and the exact
 * upstream URL. The signature rides in the imagor path, which imagor itself only accepts when signed.
 */
export function signOrigin(secret: string, source: SourceId, url: string): string {
  return createHmac("sha256", secret).update(`origin\n${source}\n${url}`).digest("base64url");
}

export function verifyOrigin(secret: string, source: SourceId, url: string, sig: string): boolean {
  const expected = Buffer.from(signOrigin(secret, source, url));
  const given = Buffer.from(sig);

  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The upstream URL as one path segment, so the imagor path has no query string to mangle. */
export function encodeTarget(url: string): string {
  return Buffer.from(url, "utf8").toString("base64url");
}

export function decodeTarget(target: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(target)) {
    return null;
  }

  return Buffer.from(target, "base64url").toString("utf8");
}

/** The path under the origin base URL imagor loads: `<source>/<signature>/<target>`. */
export function originPath(secret: string, source: SourceId, url: string): string {
  return `${source}/${signOrigin(secret, source, url)}/${encodeTarget(url)}`;
}
