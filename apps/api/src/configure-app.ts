import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";

import type { Env } from "./config/env";
import { registerHttpCache } from "./http-cache";

/** The origin route carries a whole upstream URL, base64 encoded, as one path segment; Fastify's default 100 characters answers 414 to real CDN URLs. */
export const createAdapter = () => new FastifyAdapter({ routerOptions: { maxParamLength: 2048 } });

export const OPENAPI_PATH = "openapi.json";

/** Everything the served app and the OpenAPI dump must share, so the spec on disk is the spec on the wire. */
export function configureApp(app: NestFastifyApplication, env: Pick<Env, "CORS_ORIGINS">) {
  app.enableCors({ origin: env.CORS_ORIGINS });
  app.enableShutdownHooks();
  registerHttpCache(app.getHttpAdapter().getInstance());

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("Nocturne API").setVersion("0.0.0").build(),
    { operationIdFactory: (_controller, method) => method }
  );

  // ui:false serves only the JSON; the docs UI needs @fastify/static and is not needed yet.
  SwaggerModule.setup("docs", app, cleanupOpenApiDoc(document), {
    ui: false,
    jsonDocumentUrl: OPENAPI_PATH,
  });
}
