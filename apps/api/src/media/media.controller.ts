import { SkipRateLimit } from "../auth/user-rate-limit";
import { NoRequestTimeout } from "../platform/security/request-timeout";
import { Controller, Get, Head, Headers, Inject, Param, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiParam, ApiProduces, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { FastifyReply, FastifyRequest } from "fastify";
import { Readable } from "node:stream";

import { CurrentViewer, type Viewer } from "../auth/viewer";
import type { MediaReply } from "./media.service";
import { MediaService } from "./media.service";
import { Public } from "../authz/access";

export type Handler = (signal: AbortSignal, method: "GET" | "HEAD") => Promise<MediaReply>;

/**
 * Runs `handler` with a signal that aborts when the client goes away, then writes the reply. The upstream
 * body is piped, so a client that stops reading stops the download from the CDN too.
 */
export async function serve(req: FastifyRequest, reply: FastifyReply, handler: Handler): Promise<void> {
  const abort = new AbortController();
  const method = req.method === "HEAD" ? "HEAD" : "GET";

  reply.raw.once("close", () => {
    if (!reply.raw.writableFinished) {
      abort.abort(new Error("client went away"));
    }
  });

  let result: MediaReply;

  try {
    result = await handler(abort.signal, method);
  } catch (error) {
    if (abort.signal.aborted) {
      return;
    }

    throw error;
  }

  // Fastify would replace a HEAD or 416 answer's Content-Length with the empty payload's 0.
  if (!result.body) {
    reply.hijack();
    reply.raw.writeHead(result.status, result.headers);
    reply.raw.end();
    return;
  }

  void reply.status(result.status).headers(result.headers);

  const stream = Readable.fromWeb(result.body);

  stream.once("error", () => {
    reply.raw.destroy();
  });

  void reply.send(stream);
}

/** `GET /posts/:id/download`: the original as an attachment named `<source>-<id>.<ext>`. */
@ApiTags("posts")
@NoRequestTimeout()
@SkipRateLimit()
@Public()
@Controller("posts")
export class PostDownloadController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Get(":id/download")
  @Head(":id/download")
  @ApiOperation({
    operationId: "downloadPost",
    summary: "A Post's original file as a download, with HTTP range support",
  })
  @ApiParam({ name: "id", description: "Composite id, such as danbooru:123" })
  @ApiResponse({ status: 200, description: "The whole file, as an attachment." })
  @ApiResponse({ status: 206, description: "The requested byte range." })
  @ApiResponse({ status: 416, description: "The range starts past the end of the file." })
  download(
    @Param("id") id: string,
    @Headers("range") range: string | undefined,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
    @CurrentViewer() viewer: Viewer
  ) {
    return serve(req, reply, (signal, method) =>
      this.media.download(id, range, { method, signal }, viewer)
    );
  }
}

@ApiTags("media")
@NoRequestTimeout()
@SkipRateLimit()
@Public()
@Controller("media")
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  @Get("video/:id")
  @Head("video/:id")
  @ApiOperation({
    operationId: "streamVideo",
    summary: "A video Post's original file, streamed with HTTP range support",
  })
  @ApiParam({ name: "id", description: "Composite id, such as danbooru:123" })
  @ApiProduces("video/mp4", "video/webm")
  @ApiResponse({ status: 200, description: "The whole file." })
  @ApiResponse({ status: 206, description: "The requested byte range." })
  @ApiResponse({ status: 416, description: "The range starts past the end of the file." })
  video(
    @Param("id") id: string,
    @Headers("range") range: string | undefined,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
    @CurrentViewer() viewer: Viewer
  ) {
    return serve(req, reply, (signal, method) =>
      this.media.video(id, range, { method, signal }, viewer)
    );
  }

  /**
   * For imagor only: it loads a Source's original through us when that Source is switched to the origin
   * route. Every URL is signed by the API, so this fetches nothing else. Keep it off the public internet.
   */
  @Get("origin/:source/:sig/:target")
  @Head("origin/:source/:sig/:target")
  @ApiOperation({
    operationId: "loadOrigin",
    summary: "Internal: an original image for imagor, fetched with the Source's headers",
  })
  @ApiResponse({ status: 200, description: "The image bytes." })
  @ApiResponse({ status: 403, description: "Unsigned, or not a host of the Source." })
  origin(
    @Param("source") source: string,
    @Param("sig") sig: string,
    @Param("target") target: string,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply
  ) {
    return serve(req, reply, (signal, method) =>
      this.media.origin(source, sig, target, { method, signal })
    );
  }
}
