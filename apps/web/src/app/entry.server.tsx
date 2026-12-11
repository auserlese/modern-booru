import { PassThrough } from "node:stream";

import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import { type EntryContext, ServerRouter } from "react-router";

import { contentSecurityPolicy, createNonce } from "./csp.server";
import { NonceContext } from "./nonce";
import { posthogServerLogger } from "./lib/posthog-logs.server";
import { handleError } from "./lib/posthog.server";

export { handleError };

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
    posthogServerLogger?.emit({
      severityText: "info",
      body: "server_render_started",
    });

    if (process.env.NODE_ENV === "production") {
      responseHeaders.set("Content-Security-Policy", contentSecurityPolicy(nonce));
    }

    // The page depends on the visitor (Safe mode, the session), so no shared cache may keep it.
    responseHeaders.set("Cache-Control", "private, no-cache");
    responseHeaders.append("Vary", "Cookie");

    const { pipe, abort } = renderToPipeableStream(
      <NonceContext.Provider value={nonce}>
        <ServerRouter
          context={routerContext}
          url={request.url}
          nonce={nonce}
        />
      </NonceContext.Provider>,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;
          posthogServerLogger?.emit({
            severityText: "info",
            body: "server_render_shell_ready",
          });

          const body = new PassThrough();
          const stream = createReadableStreamFromReadable(body);

          responseHeaders.set("Content-Type", "text/html");
          resolve(new Response(stream, { headers: responseHeaders, status }));
          pipe(body);
        },
        onShellError(error: unknown) {
          posthogServerLogger?.emit({
            severityText: "error",
            body: "server_render_shell_failed",
          });
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        onError(error: unknown) {
          status = 500;

          // Errors after the shell was sent cannot change the response status, so React Router
          // does not call its exported handler for them. Send them through the same handler here.
          if (shellRendered) {
            if (handleError) {
              void handleError(error, { request });
            } else {
              // oxlint-disable-next-line no-console -- preserves the existing server render error log
              console.error(error);
            }
          }
        },
      }
    );

    setTimeout(abort, ABORT_DELAY_MS);
  });
}
