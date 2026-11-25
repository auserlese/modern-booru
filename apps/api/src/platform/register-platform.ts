import helmet from "@fastify/helmet";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";

import { MetricsService } from "./metrics/metrics.service";
import { REQUEST_ID_HEADER } from "./request-id";
import { ShutdownState } from "./shutdown";
import { inSeconds, TIME_UNIT } from "./duration";

/**
 * What belongs on the Fastify instance rather than in a Nest module:
 * - security headers for a JSON API (helmet: no HTML, so CSP is `default-src 'none'`; no HSTS, nginx owns it per scheme),
 * - `Connection: close` on answers sent while shutting down (see ShutdownState),
 * - the request id echoed on every answer, so a caller can quote it,
 * - the HTTP duration histogram, labelled by route pattern.
 */
export async function registerPlatform(app: NestFastifyApplication) {
  await app.register(helmet, {
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    frameguard: { action: "deny" },
    hsts: false,
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  });

  const fastify = app.getHttpAdapter().getInstance();
  const metrics = app.get(MetricsService);
  const shutdown = app.get(ShutdownState);

  fastify.addHook("onRequest", (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });

  fastify.addHook("onSend", (_request, reply, _payload, done) => {
    if (shutdown.closing) {
      void reply.header("connection", "close");
    }

    done();
  });

  fastify.addHook("onResponse", (request, reply, done) => {
    metrics.observeHttp({
      method: request.method,
      route: request.routeOptions.url ?? "unmatched",
      status: reply.statusCode,
      seconds: inSeconds(reply.elapsedTime, TIME_UNIT.MILLISECOND),
    });
    done();
  });
}
