import { PassThrough } from "node:stream";

import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import { type EntryContext, ServerRouter } from "react-router";

import { contentSecurityPolicy, createNonce } from "./csp.server";

const ABORT_DELAY_MS = 10_000;

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext
) {
  return new Promise<Response>((resolve, reject) => {
    let shellRendered = false;
    let status = responseStatusCode;
    const nonce = createNonce();
    // A crawler gets the whole page; a browser gets the shell at once and the rest streamed in.
    const readyOption = isbot(request.headers.get("user-agent")) ? "onAllReady" : "onShellReady";

    if (process.env.NODE_ENV === "production") {
      responseHeaders.set("Content-Security-Policy", contentSecurityPolicy(nonce));
    }

    // The page depends on the visitor (Safe mode, the session), so no shared cache may keep it.
    responseHeaders.set("Cache-Control", "private, no-cache");
    responseHeaders.append("Vary", "Cookie");

    const { pipe, abort } = renderToPipeableStream(
      <ServerRouter
        context={routerContext}
        url={request.url}
        nonce={nonce}
      />,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;

          const body = new PassThrough();
          const stream = createReadableStreamFromReadable(body);

          responseHeaders.set("Content-Type", "text/html");
          resolve(new Response(stream, { headers: responseHeaders, status }));
          pipe(body);
        },
        onShellError(error: unknown) {
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        onError(error: unknown) {
          status = 500;

          // Errors after the shell was sent are logged; the stream cannot change its status any more.
          if (shellRendered) {
            // oxlint-disable-next-line no-console -- the server's only log of a render that failed mid-stream
            console.error(error);
          }
        },
      }
    );

    setTimeout(abort, ABORT_DELAY_MS);
  });
}
