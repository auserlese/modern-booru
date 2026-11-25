import type { SourceId } from "@nocturne/schemas";

import { SourceError } from "../sources/errors";
import { isAllowedMediaUrl, MEDIA_POLICIES } from "./policy";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

/** What the fetcher needs of `fetch`, so a test can pass a plain function. */
export type FetchLike = (url: URL, init: RequestInit) => Promise<Response>;

export type MediaFetcherOptions = {
  userAgent: string;
  extraHosts?: readonly string[];
  /** Time to the first byte of the answer; the body streams for as long as the client keeps reading. */
  headersTimeoutMs?: number;
  fetch?: FetchLike;
};

export type OpenOptions = {
  method?: "GET" | "HEAD";
  /** A Range header value for the upstream, already resolved by us. */
  range?: string;
  signal: AbortSignal;
};

/**
 * The only way media bytes leave a Source's CDN. The caller names a Source and a URL it got from an adapter
 * or from a signed path; this refuses any URL the Source's policy does not list, follows no redirects (a
 * redirect could leave the allowlist), and aborts the upstream request when `signal` aborts.
 */
export class MediaFetcher {
  private readonly fetchImpl: FetchLike;
  private readonly headersTimeoutMs: number;

  constructor(private readonly options: MediaFetcherOptions) {
    this.fetchImpl = options.fetch ?? fetch;
    this.headersTimeoutMs = options.headersTimeoutMs ?? inMilliseconds(15, TIME_UNIT.SECOND);
  }

  allows(source: SourceId, url: URL): boolean {
    return isAllowedMediaUrl(source, url, this.options.extraHosts);
  }

  async open(source: SourceId, rawUrl: string, options: OpenOptions): Promise<Response> {
    const url = URL.canParse(rawUrl) ? new URL(rawUrl) : null;

    if (!url || !this.allows(source, url)) {
      throw new SourceError("forbidden", "This host is not a media host of the Source.");
    }

    const { referer } = MEDIA_POLICIES[source];
    const upstream = new AbortController();
    const forward = () => upstream.abort(options.signal.reason);

    if (options.signal.aborted) {
      forward();
    } else {
      options.signal.addEventListener("abort", forward, { once: true });
    }

    const timer = setTimeout(() => {
      upstream.abort(new DOMException("The Source took too long to answer.", "TimeoutError"));
    }, this.headersTimeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method: options.method ?? "GET",
        redirect: "manual",
        signal: upstream.signal,
        headers: {
          "user-agent": this.options.userAgent,
          accept: "*/*",
          // The byte count we promise the client is the file's, so no transfer coding in between.
          "accept-encoding": "identity",
          ...(referer ? { referer } : {}),
          ...(options.range ? { range: options.range } : {}),
        },
      });

      if (response.status === 404 || response.status === 410) {
        await response.body?.cancel();
        throw new SourceError("not_found", "The Source no longer has this file.");
      }

      return response;
    } catch (error) {
      if (error instanceof SourceError || options.signal.aborted) {
        throw error;
      }

      const reason: unknown = upstream.signal.reason;

      if (reason instanceof DOMException && reason.name === "TimeoutError") {
        throw new SourceError("upstream_timeout", "The Source took too long to answer.", {
          cause: error,
        });
      }

      throw new SourceError("upstream_unavailable", "The Source could not be reached.", {
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
