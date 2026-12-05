import { PassThrough, Transform } from "node:stream";
import { StringDecoder } from "node:string_decoder";

import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import { type EntryContext, ServerRouter } from "react-router";

import { contentSecurityPolicy, createNonce } from "./csp.server";
import { NonceContext } from "./nonce";
import { posthogServerLogger } from "./lib/posthog-logs.server";
import { handleError } from "./lib/posthog.server";

export { handleError };

// What React Router writes to start the browser side: a module script and the preloads of everything it imports.
// They are marked here and woken by the head script (see `themeBootstrapScript`) once the page has loaded, so the
// first screen's CSS, fonts and images have the connection to themselves while the app's JavaScript waits.
const DEFERRALS: readonly (readonly [string, string])[] = [
  ['rel="modulepreload"', 'rel="x-defer-modulepreload"'],
  ['type="module" async=""', 'type="text/x-defer-module"'],
];
const LONGEST_TOKEN = Math.max(...DEFERRALS.map(([token]) => token.length));

const rewrite = (text: string) =>
  DEFERRALS.reduce((html, [token, replacement]) => html.replaceAll(token, replacement), text);

/** Where `text` can be cut without splitting a token, close to `limit` and never past it. */
function safeCut(text: string, limit: number): number {
  let cut = limit;

  for (const [token] of DEFERRALS) {
    for (let at = text.indexOf(token); at !== -1; at = text.indexOf(token, at + 1)) {
      if (at < cut && cut < at + token.length) {
        cut = at;
      }
    }
  }

  return cut;
}

/** Rewrites the tokens above in a stream of HTML, holding back the tail of each chunk so a token is never cut in two. */
function deferHydration() {
  let carry = "";
  const decoder = new StringDecoder("utf8");

  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      const text = carry + decoder.write(chunk);
      // A token that starts in the last stretch may continue in the next chunk.
      const cut = safeCut(text, Math.max(0, text.length - (LONGEST_TOKEN - 1)));

      carry = text.slice(cut);
      done(null, rewrite(text.slice(0, cut)));
    },
    flush(done) {
      done(null, rewrite(carry + decoder.end()));
    },
  });
}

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
          // The dev server's scripts are not the built ones, so they are left alone.
          if (process.env.NODE_ENV === "production") {
            const deferred = deferHydration();

            deferred.pipe(body);
            pipe(deferred);
          } else {
            pipe(body);
          }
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
