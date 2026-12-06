import type { IncomingMessage } from "node:http";

import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";

import type { Env } from "./config/env";
import { registerHttpCache } from "./http-cache";
import { requestIdOf } from "./platform/request-id";
import { registerPlatform } from "./platform/register-platform";
import { parseTrustProxy } from "./platform/security/trust-proxy";

/**
 * The origin route carries a whole upstream URL, base64 encoded, as one path segment; Fastify's default 100 characters answers 414 to real CDN URLs.
 * The request id is the caller's `X-Request-Id` when it is well formed, else a UUID (the logger and the CLS context use the same one).
 */
export const createAdapter = (env: Pick<Env, "TRUST_PROXY" | "BODY_LIMIT_BYTES">) =>
  new FastifyAdapter({
    routerOptions: { maxParamLength: 2048 },
    bodyLimit: env.BODY_LIMIT_BYTES,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    genReqId: (request: IncomingMessage) => requestIdOf(request),
  });

export const OPENAPI_PATH = "openapi.json";
export const DOCS_PATH = "docs";
const DOCS_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'";

/** Everything the served app and the OpenAPI dump must share, so the spec on disk is the spec on the wire. */
export async function configureApp(
  app: NestFastifyApplication,
  env: Pick<Env, "CORS_ORIGINS" | "NODE_ENV" | "OPENAPI_ENABLED">
) {
  // An empty list sends no CORS headers at all (the web app and the API share one origin); a listed origin is echoed, nothing else.
  app.enableCors({ origin: env.CORS_ORIGINS });
  await registerPlatform(app);
  registerHttpCache(app.getHttpAdapter().getInstance());

  // The spec lists every route, so production serves it only when the operator asks (OPENAPI_ENABLED=true).
  if (!(env.OPENAPI_ENABLED ?? env.NODE_ENV !== "production")) {
    return;
  }

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("Unibooru API").setVersion("0.0.0").build(),
    { operationIdFactory: (_controller, method) => method }
  );

  // The UI's scripts and styles are served from the same origin; the JSON-only CSP set by registerPlatform would block them.
  app
    .getHttpAdapter()
    .getInstance()
    .addHook("onRequest", (request, reply, done) => {
      const path = request.url.split("?")[0] ?? "";

      if (path === `/${DOCS_PATH}`) {
        // Relative, so it lands on /api/docs/ behind nginx (the UI loads its assets relative to the trailing slash).
        void reply.redirect(`${DOCS_PATH}/`, 301);

        return;
      }

      if (path.startsWith(`/${DOCS_PATH}/`)) {
        void reply.header("content-security-policy", DOCS_CSP);
      }

      done();
    });

  SwaggerModule.setup(DOCS_PATH, app, cleanupOpenApiDoc(document), {
    jsonDocumentUrl: OPENAPI_PATH,
    customSiteTitle: "Unibooru API",
  });
}
