import { createHash } from "node:crypto";

import type { SourceId } from "@unibooru/schemas";

/**
 * Names the upstream behind a Source: the Source plus a short hash of its effective base URL. Cache entries and
 * rate limit buckets carry it, so a fake upstream (or a mirror) never shares them with the real site.
 */
export function upstreamIdOf(source: SourceId, baseUrl: string): string {
  const origin = new URL(baseUrl).href.replace(/\/$/, "");

  return `${source}@${createHash("sha1").update(origin).digest("hex").slice(0, 8)}`;
}
