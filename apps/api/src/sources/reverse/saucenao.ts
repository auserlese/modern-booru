import { clamp } from "es-toolkit";
import type { ReverseMatch } from "@unibooru/schemas";
import { z } from "zod";

import { SourceError } from "../errors";
import type { RateLimiter } from "../limits/rate-limiter";
import type { BucketConfig } from "../limits/token-bucket";
import { inMilliseconds, TIME_UNIT } from "../../platform/duration";

/** What a SauceNAO match looks like before it is a `ReverseMatch`: no thumbnail, which only our own Posts have. */
export type OutsideMatch = Omit<ReverseMatch, "thumbnail" | "provider"> & { provider: "saucenao" };

/** The free tier allows 6 searches per 30 seconds and 200 a day; one slot per 5 seconds with a burst of 3 stays under the first. */
export const SAUCENAO_BUCKET: BucketConfig = { capacity: 3, refillPerSecond: 0.2 };

const responseSchema = z.looseObject({
  header: z.looseObject({ status: z.number().optional(), message: z.string().optional() }),
  results: z
    .array(
      z.looseObject({
        header: z.looseObject({
          similarity: z.union([z.string(), z.number()]),
          index_name: z.string().optional(),
          width: z.number().optional(),
          height: z.number().optional(),
        }),
        data: z.looseObject({ ext_urls: z.array(z.string()).optional() }).default({}),
      })
    )
    .default([]),
});

const KNOWN_HOSTS: [RegExp, string][] = [
  [/(^|\.)pixiv\.net$/, "Pixiv"],
  [/(^|\.)donmai\.us$/, "Danbooru"],
  [/(^|\.)gelbooru\.com$/, "Gelbooru"],
  [/(^|\.)e621\.net$/, "e621"],
  [/(^|\.)yande\.re$/, "yande.re"],
  [/(^|\.)konachan\.(com|net)$/, "Konachan"],
  [/(^|\.)twitter\.com$|(^|\.)x\.com$/, "X"],
  [/(^|\.)deviantart\.com$/, "DeviantArt"],
  [/(^|\.)artstation\.com$/, "ArtStation"],
  [/(^|\.)seiga\.nicovideo\.jp$/, "Niconico Seiga"],
];

/** A match's site name: a known host, else the host itself, else SauceNAO's index name without its "Index #n:" and file parts. */
function nameOf(url: URL, indexName: string | undefined): string {
  const known = KNOWN_HOSTS.find(([pattern]) => pattern.test(url.hostname));

  if (known) {
    return known[1];
  }

  const cleaned = (indexName ?? "").replace(/^Index #\d+:\s*/, "").replace(/\s+-\s+.*$/, "").trim();

  return cleaned || url.hostname;
}

export type SauceNaoOptions = {
  apiKey: string;
  baseUrl: string;
  userAgent: string;
  limiter: RateLimiter;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

/**
 * SauceNAO's search API (saucenao.com/user.php?page=search-api), the optional provider. It is given the Post's
 * public original URL and the server's own key; an Account's Credentials never come near it, and the key never
 * appears in an error or a log.
 */
export class SauceNaoClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: SauceNaoOptions) {
    this.fetchImpl = options.fetch ?? fetch;
  }

  async search(imageUrl: string, { safe }: { safe: boolean }): Promise<OutsideMatch[]> {
    await this.options.limiter.acquire("saucenao", SAUCENAO_BUCKET);

    const url = new URL("/search.php", this.options.baseUrl);

    url.searchParams.set("output_type", "2");
    url.searchParams.set("api_key", this.options.apiKey);
    url.searchParams.set("db", "999");
    url.searchParams.set("numres", "10");
    // 3 hides everything SauceNAO even suspects of being explicit, which is what Safe mode asks for.
    url.searchParams.set("hide", safe ? "3" : "0");
    url.searchParams.set("url", imageUrl);

    let response: Response;

    try {
      response = await this.fetchImpl(url, {
        headers: { "user-agent": this.options.userAgent, accept: "application/json" },
        signal: AbortSignal.timeout(this.options.timeoutMs ?? inMilliseconds(15, TIME_UNIT.SECOND)),
      });
    } catch (error) {
      const timeout = error instanceof DOMException && error.name === "TimeoutError";

      throw new SourceError(timeout ? "upstream_timeout" : "upstream_unavailable", "SauceNAO could not be reached.");
    }

    if (response.status === 429) {
      throw new SourceError("upstream_rate_limited", "SauceNAO is rate limiting us; try again later.");
    }

    if (response.status === 401 || response.status === 403) {
      throw new SourceError("upstream_unavailable", "SauceNAO refused the server's API key.");
    }

    if (!response.ok) {
      throw new SourceError("upstream_unavailable", `SauceNAO answered ${response.status}.`);
    }

    const parsed = responseSchema.safeParse(await response.json().catch(() => null));

    if (!parsed.success) {
      throw new SourceError("upstream_unavailable", "SauceNAO sent an answer we do not understand.");
    }

    const { header, results } = parsed.data;

    // Its own status: 0 is fine, above 0 is its server, below 0 is us (a bad key, a bad image, the daily limit).
    if (header.status !== undefined && header.status !== 0) {
      throw new SourceError(
        header.status < 0 ? "upstream_rejected" : "upstream_unavailable",
        "SauceNAO did not run the search."
      );
    }

    return results.flatMap((result) => {
      const link = (result.data.ext_urls ?? []).find((candidate) => /^https?:\/\//i.test(candidate) && URL.canParse(candidate));
      const similarity = Number(result.header.similarity);

      if (!link || !Number.isFinite(similarity)) {
        return [];
      }

      const width = result.header.width;
      const height = result.header.height;

      return [
        {
          provider: "saucenao" as const,
          sourceName: nameOf(new URL(link), result.header.index_name),
          url: link,
          similarity: clamp(similarity, 0, 100),
          width: width && width > 0 ? Math.trunc(width) : null,
          height: height && height > 0 ? Math.trunc(height) : null,
        },
      ];
    });
  }
}
