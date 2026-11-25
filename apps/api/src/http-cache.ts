import { createHash } from "node:crypto";

import type { FastifyInstance } from "fastify";
import { inSeconds, TIME_UNIT } from "./platform/duration";

/**
 * What a browser or shared cache may do with a read endpoint's answer.
 * `private` answers depend on the viewer (Safe mode, Blacklist, Credential), so they are revalidated on every
 * use (`no-cache`) and filed under the cookie (`Vary: Cookie`): a 304 costs the API a cached read, not a body.
 * Tags and the Source list do not depend on Safe mode or the Blacklist, so they may be reused without asking.
 */
export type HttpCachePolicy = { control: string; varyCookie: boolean };

const REVALIDATE: HttpCachePolicy = { control: "private, no-cache", varyCookie: true };
const TAGS: HttpCachePolicy = { control: `private, max-age=${inSeconds(5, TIME_UNIT.MINUTE)}, stale-while-revalidate=${inSeconds(10, TIME_UNIT.MINUTE)}`, varyCookie: true };
const SOURCES: HttpCachePolicy = { control: `public, max-age=${inSeconds(5, TIME_UNIT.MINUTE)}, stale-while-revalidate=${inSeconds(10, TIME_UNIT.MINUTE)}`, varyCookie: false };

/** The policy of a GET to `path` (no query string), or null where the route sets its own headers or must not be stored. */
export function httpCachePolicy(path: string): HttpCachePolicy | null {
  if (path === "/sources") {
    return SOURCES;
  }

  if (path.startsWith("/tags/")) {
    return TAGS;
  }

  if (path === "/posts" || path === "/pools" || /^\/pools\/[^/]+(\/posts)?$/.test(path) || /^\/posts\/[^/]+$/.test(path)) {
    return REVALIDATE;
  }

  if (/^\/posts\/[^/]+\/(notes|similar|more-from-artist)$/.test(path)) {
    return REVALIDATE;
  }

  return null;
}

const weakEtag = (payload: string | Buffer) => `W/"${createHash("sha1").update(payload).digest("base64url").slice(0, 27)}"`;

const stripWeak = (value: string) => value.trim().replace(/^W\//, "");

/** True when `If-None-Match` lists `etag` (weak comparison) or is `*`. */
export function matchesEtag(header: string | undefined, etag: string): boolean {
  if (!header) {
    return false;
  }

  return header.trim() === "*" || header.split(",").some((candidate) => stripWeak(candidate) === stripWeak(etag));
}

/** Cache-Control, ETag, Vary and 304 on the read endpoints `httpCachePolicy` names. Never touches an answer other than a 200 JSON body. */
export function registerHttpCache(fastify: FastifyInstance): void {
  fastify.addHook("onSend", (request, reply, payload, done) => {
    const policy = request.method === "GET" && reply.statusCode === 200 ? httpCachePolicy(request.url.split("?")[0] ?? "") : null;

    if (!policy || reply.hasHeader("cache-control") || (typeof payload !== "string" && !Buffer.isBuffer(payload))) {
      done(null, payload);
      return;
    }

    const etag = weakEtag(payload);

    void reply.header("cache-control", policy.control).header("etag", etag);

    if (policy.varyCookie) {
      const existing = reply.getHeader("vary");

      void reply.header("vary", [typeof existing === "string" ? existing : "", "Cookie"].filter(Boolean).join(", "));
    }

    if (matchesEtag(request.headers["if-none-match"], etag)) {
      void reply.code(304).removeHeader("content-length").removeHeader("content-type");
      done(null, "");
      return;
    }

    done(null, payload);
  });
}
