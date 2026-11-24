import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const REQUEST_ID_HEADER = "x-request-id";

/** What a caller may send as its own id: short, printable, no spaces. Anything else is replaced, so a header can never forge a log line. */
const ACCEPTED = /^[A-Za-z0-9._:-]{1,128}$/;

const assigned = new WeakMap<object, string>();

/**
 * The id of a request: the caller's `X-Request-Id` when it is well formed, else a new UUID.
 * Remembered per request, so Fastify, the logger and the CLS context all agree on one id.
 */
export function requestIdOf(request: Pick<IncomingMessage, "headers">): string {
  const known = assigned.get(request);

  if (known) {
    return known;
  }

  const sent = request.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(sent) ? sent[0] : sent;
  const id = candidate !== undefined && ACCEPTED.test(candidate) ? candidate : randomUUID();

  assigned.set(request, id);

  return id;
}
