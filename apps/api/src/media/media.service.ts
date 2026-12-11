import { Inject, Injectable } from "@nestjs/common";
import { type SourceId, sourceIdSchema, sourceMedia } from "@unibooru/schemas";


import type { Viewer } from "../auth/viewer";
import { SourceError } from "../sources/errors";
import { extensionOf } from "../sources/shared/helpers";
import { SourcesService } from "../sources/sources.service";
import type { MediaFetcher } from "./media-fetcher";
import { resolveRange } from "./range";
import { decodeTarget, verifyRelay } from "./relay-signature";
import { MEDIA_FETCHER } from "./tokens";
import { ENV } from "../config/tokens";
import type { Env } from "../config/env";
import { inSeconds, TIME_UNIT } from "../platform/duration";

/** A reply the controller writes as is. `body` is null for HEAD and for errors that carry no payload. */
export type MediaReply = {
  status: 200 | 206 | 416;
  headers: Record<string, string>;
  body: ReadableStream<Uint8Array> | null;
};

const IMAGE_CACHE = `private, max-age=${inSeconds(1, TIME_UNIT.WEEK)}, immutable`;
const VIDEO_CACHE = `private, max-age=${inSeconds(1, TIME_UNIT.DAY)}`;

export type MediaRequest = { method: "GET" | "HEAD"; signal: AbortSignal };

@Injectable()
export class MediaService {
  constructor(
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(MEDIA_FETCHER) private readonly fetcher: MediaFetcher,
    @Inject(ENV) private readonly env: Pick<Env, "AUTH_SECRET">
  ) {}

  /**
   * A Post's original video, for its download. The upstream URL comes from the adapter by PostId, never from the client. The
   * range is resolved here against the size the Source reported, then asked of the CDN as an exact range.
   */
  async video(
    postId: string,
    rangeHeader: string | undefined,
    { method, signal }: MediaRequest,
    viewer: Viewer
  ): Promise<MediaReply> {
    const { media } = await this.sources.getSourcePost(postId, viewer);
    const { video } = media;

    if (!video) {
      throw new SourceError("not_found", "This post has no video.");
    }

    const range = resolveRange(rangeHeader, video.size);
    const common = {
      "accept-ranges": "bytes",
      "content-type": video.mimeType,
      "cache-control": VIDEO_CACHE,
    };

    if (range.kind === "unsatisfiable") {
      return {
        status: 416,
        headers: { ...common, "content-range": `bytes */${video.size}` },
        body: null,
      };
    }

    const [start, end] = range.kind === "partial" ? [range.start, range.end] : [0, video.size - 1];
    const headers = {
      ...common,
      "content-length": String(end - start + 1),
      ...(range.kind === "partial"
        ? { "content-range": `bytes ${start}-${end}/${video.size}` }
        : {}),
    };
    const status = range.kind === "partial" ? 206 : 200;

    if (method === "HEAD") {
      return { status, headers, body: null };
    }

    const upstream = await this.fetcher.open(this.sourceOf(postId), video.url, {
      signal,
      ...(range.kind === "partial" ? { range: `bytes=${start}-${end}` } : {}),
    });

    if (upstream.status !== status) {
      await upstream.body?.cancel();
      throw new SourceError("upstream_unavailable", `The Source answered ${upstream.status}.`);
    }

    return { status, headers, body: upstream.body };
  }

  /**
   * A Post's original file as a download. The URL comes from the adapter by PostId. A video reuses the sized
   * range logic; an image has no size we trust, so one valid single range is passed to the CDN and its answer
   * (200, 206 or 416) is relayed with its own length headers.
   */
  async download(
    postId: string,
    rangeHeader: string | undefined,
    request: MediaRequest,
    viewer: Viewer
  ): Promise<MediaReply> {
    const post = await this.sources.getSourcePost(postId, viewer);
    const attachment = (url: string, fallback: string) => {
      const extension = extensionOf(url);
      const safe = /^[a-z0-9]{1,5}$/.test(extension) ? extension : fallback;

      return `attachment; filename="${post.source}-${post.sourceId}.${safe}"`;
    };

    if (post.media.video) {
      const reply = await this.video(postId, rangeHeader, request, viewer);

      return {
        ...reply,
        headers: {
          ...reply.headers,
          "content-disposition": attachment(post.media.video.url, post.media.video.mimeType === "video/webm" ? "webm" : "mp4"),
        },
      };
    }

    // The last display image is the original on every adapter (smaller samples come first).
    const original = post.media.display.at(-1);

    if (!original) {
      throw new SourceError("not_found", "This post has no file to download.");
    }

    const upstream = await this.open(post.source, original.url, rangeHeader, request);

    return this.passthrough(upstream, request, {
      "content-disposition": attachment(original.url, "jpg"),
      "cache-control": VIDEO_CACHE,
    });
  }

  /**
   * One file of a Source whose CDN refuses the browser (`sourceMedia[source].relay`). The address carries the upstream
   * URL and our signature over it, so nothing is looked up: the signature, then the Source's media hosts (in the
   * fetcher), decide what is fetched. A video is the same file with a range, so it takes the same road.
   */
  async relay(
    sourceParam: string,
    signature: string,
    target: string,
    rangeHeader: string | undefined,
    request: MediaRequest
  ): Promise<MediaReply> {
    const parsed = sourceIdSchema.safeParse(sourceParam);
    const url = decodeTarget(target);

    if (!parsed.success || !sourceMedia[parsed.data].relay) {
      throw new SourceError("not_found", "This Source's files are not relayed.");
    }

    if (url === null || !verifyRelay(this.env.AUTH_SECRET, parsed.data, url, signature)) {
      throw new SourceError("forbidden", "This address was not made by this server.");
    }

    const upstream = await this.open(parsed.data, url, rangeHeader, request);

    return this.passthrough(upstream, request, { "cache-control": IMAGE_CACHE });
  }

  private open(source: SourceId, url: string, rangeHeader: string | undefined, request: MediaRequest) {
    const range =
      rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim()) && rangeHeader.trim() !== "bytes="
        ? rangeHeader.trim()
        : undefined;

    return this.fetcher.open(source, url, {
      method: request.method,
      signal: request.signal,
      ...(range ? { range } : {}),
    });
  }

  /** The CDN's answer (200, 206 or 416) with its own length headers; anything else is an error. */
  private async passthrough(
    upstream: Awaited<ReturnType<MediaFetcher["open"]>>,
    request: MediaRequest,
    headers: Record<string, string>
  ): Promise<MediaReply> {
    const { status } = upstream;

    if (status !== 200 && status !== 206 && status !== 416) {
      await upstream.body?.cancel();
      throw new SourceError("upstream_unavailable", `The Source answered ${upstream.status}.`);
    }

    const copy = (name: string) => {
      const value = upstream.headers.get(name);

      return value ? { [name]: value } : {};
    };
    const type = upstream.headers.get("content-type") ?? "";

    return {
      status,
      headers: {
        "content-type": type.startsWith("image/") || type.startsWith("video/") ? type : "application/octet-stream",
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
        ...headers,
        ...copy("content-length"),
        ...copy("content-range"),
      },
      body: request.method === "HEAD" || status === 416 ? null : upstream.body,
    };
  }

  private sourceOf(postId: string) {
    return sourceIdSchema.parse(postId.split(":")[0]);
  }
}
