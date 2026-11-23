import type { SourceId } from "@nocturne/schemas";

import { SourceError } from "./errors";
import type { RequestAuth } from "./credentials";
import type { RateLimiter } from "./limits/rate-limiter";
import type { BucketConfig } from "./limits/token-bucket";
import { upstreamIdOf } from "./upstream-id";

/** A non-2xx answer the shared client does not classify; the adapter knows its Source's meaning for it. */
export class UpstreamStatusError extends Error {
  constructor(
    readonly status: number,
    readonly body: string
  ) {
    super(`Upstream answered ${status}`);
    this.name = "UpstreamStatusError";
  }
}

export type UpstreamClientOptions = {
  source: SourceId;
  baseUrl: string;
  userAgent: string;
  bucket: BucketConfig;
  /** Budget for this Source across every bucket (anonymous, server key and each reader's own Credential). Absent means none. */
  ceiling?: BucketConfig;
  limiter: RateLimiter;
  timeoutMs?: number;
  /** Statuses this Source uses to say "slow down". 429 always counts; e621 adds 503 for its 2 requests per second cap. */
  rateLimitedStatuses?: readonly number[];
  fetch?: typeof fetch;
};

export type GetJsonOptions = {
  /** Credential parts for this request only. */
  auth?: RequestAuth;
  /** For the rare big answer (a tag summary). */
  timeoutMs?: number;
};

export type WriteOptions = {
  /** Credential parts. For a write its parameters go in the body, so a key never lands in a URL. */
  auth: RequestAuth;
  /** Parameters in the URL query. */
  params?: Record<string, string | number | undefined>;
  /** Parameters in the form body. */
  form?: Record<string, string | number | undefined>;
};

/**
 * The only way an adapter reaches its Source: rate limited, identified by User-Agent, time boxed.
 * 429 and 5xx and transport failures become typed `SourceError`s here, so no adapter repeats that mapping.
 */
export class UpstreamClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  /** Buckets are per upstream host: a fake or a mirror has its own budget, not the real site's. */
  private readonly upstream: string;

  constructor(private readonly options: UpstreamClientOptions) {
    this.upstream = upstreamIdOf(options.source, options.baseUrl);
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  private bucketKey(auth: RequestAuth | undefined): string {
    return auth?.scope ? `${this.upstream}:${auth.scope}` : this.upstream;
  }

  async getJson(
    path: string,
    params: Record<string, string | number | undefined>,
    options: GetJsonOptions = {}
  ): Promise<unknown> {
    const response = await this.send(path, params, options, "application/json");

    try {
      const text = await response.text();

      // Some Sources answer an empty body, not an empty list, when nothing matches.
      return text.trim() === "" ? null : JSON.parse(text);
    } catch (error) {
      throw new SourceError("upstream_unavailable", "The Source sent a body that is not JSON.", {
        cause: error,
      });
    }
  }

  /** For the Source endpoints that only speak XML (Gelbooru 0.2 tags). */
  async getText(
    path: string,
    params: Record<string, string | number | undefined>,
    options: GetJsonOptions = {}
  ): Promise<string> {
    return (await this.send(path, params, options, "application/xml, text/xml")).text();
  }

  /**
   * A write: POST or DELETE with a form body. Rate limited under the writer's own bucket like any request.
   * Non-2xx answers other than slow-down and 5xx come back as `UpstreamStatusError`, for the adapter to
   * judge (a repeat of something already done is a success for it).
   */
  async write(method: "POST" | "DELETE", path: string, options: WriteOptions): Promise<unknown> {
    const response = await this.send(
      path,
      options.params ?? {},
      { auth: options.auth },
      "application/json",
      { method, form: { ...options.form, ...options.auth.params } }
    );
    const text = await response.text();

    try {
      return text.trim() === "" ? null : JSON.parse(text);
    } catch {
      return null;
    }
  }

  private async send(
    path: string,
    params: Record<string, string | number | undefined>,
    options: GetJsonOptions,
    accept: string,
    write?: { method: "POST" | "DELETE"; form: Record<string, string | number | undefined> }
  ): Promise<Response> {
    const url = new URL(path, this.options.baseUrl);

    for (const [key, value] of Object.entries(write ? params : { ...params, ...options.auth?.params })) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    const body = write ? new URLSearchParams() : null;

    for (const [key, value] of Object.entries(write?.form ?? {})) {
      if (value !== undefined) {
        body?.set(key, String(value));
      }
    }

    await this.options.limiter.acquire(this.bucketKey(options.auth), this.options.bucket);

    if (this.options.ceiling) {
      await this.options.limiter.acquire(`${this.upstream}:ceiling`, this.options.ceiling);
    }

    let response: Response;

    try {
      response = await this.fetchImpl(url, {
        ...(write ? { method: write.method, body } : {}),
        headers: {
          "user-agent": this.options.userAgent,
          accept,
          ...(write ? { "content-type": "application/x-www-form-urlencoded" } : {}),
          ...options.auth?.headers,
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? this.timeoutMs),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new SourceError("upstream_timeout", "The Source took too long to answer.", {
          cause: error,
        });
      }

      throw new SourceError("upstream_unavailable", "The Source could not be reached.", {
        cause: error,
      });
    }

    if (response.ok) {
      return response;
    }

    if (response.status === 429 || this.options.rateLimitedStatuses?.includes(response.status)) {
      const retryAfter = Number(response.headers.get("retry-after"));

      throw new SourceError(
        "upstream_rate_limited",
        "The Source is rate limiting us; try again shortly.",
        Number.isFinite(retryAfter) && retryAfter > 0
          ? { retryAfterSeconds: Math.ceil(retryAfter) }
          : {}
      );
    }

    if (response.status >= 500) {
      throw new SourceError(
        "upstream_unavailable",
        `The Source is having trouble (${response.status}).`
      );
    }

    throw new UpstreamStatusError(response.status, await response.text());
  }

  /**
   * Size in bytes of a file on the Source's CDN, or null when it will not say. For Sources whose API omits it
   * and which need it to stream a video with ranges. Takes a rate limit slot like any other request.
   */
  async contentLength(fileUrl: string): Promise<number | null> {
    await this.options.limiter.acquire(this.upstream, this.options.bucket);

    try {
      const response = await this.fetchImpl(fileUrl, {
        method: "HEAD",
        headers: { "user-agent": this.options.userAgent, referer: new URL("/", this.options.baseUrl).href },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const size = Number(response.headers.get("content-length"));

      return response.ok && Number.isInteger(size) && size > 0 ? size : null;
    } catch {
      return null;
    }
  }
}
