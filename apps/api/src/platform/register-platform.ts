import helmet from "@fastify/helmet";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";

import { MetricsService } from "./metrics/metrics.service";
import { REQUEST_ID_HEADER } from "./request-id";

/**
 * What belongs on the Fastify instance rather than in a Nest module:
 * - security headers for a JSON API (helmet: no HTML, so CSP is `default-src 'none'`; no HSTS, nginx owns it per scheme),
 * - the request id echoed on every answer, so a caller can quote it,
 * - the HTTP duration histogram, labelled by route pattern.
 */
export async function registerPlatform(app: NestFastifyApplication) {
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    hsts: false,
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  });

  const fastify = app.getHttpAdapter().getInstance();
  const metrics = app.get(MetricsService);

  fastify.addHook("onRequest", (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });

  fastify.addHook("onResponse", (request, reply, done) => {
    metrics.observeHttp({
      method: request.method,
      route: request.routeOptions.url ?? "unmatched",
      status: reply.statusCode,
      seconds: reply.elapsedTime / 1000,
    });
    done();
  });
}
