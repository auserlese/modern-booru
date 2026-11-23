import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";

import { AppModule } from "./app.module";
import { ENV } from "./config/tokens";
import type { Env } from "./config/env";
import { configureApp, createAdapter } from "./configure-app";
import { RedactingLogger } from "./logging/redacting-logger";
import { nonDefaultUpstreams } from "./sources/server-config";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createAdapter(), {
    logger: new RedactingLogger(),
  });
  const env = app.get<Env>(ENV);
  const logger = new Logger("Upstreams");

  configureApp(app, env);

  // Their images are synthetic and their posts are not real: loud, so nobody mistakes this server for the real one.
  if (process.env.NODE_ENV !== "production") {
    for (const { source, url } of nonDefaultUpstreams(env)) {
      logger.warn(`${source} is NOT the real site: its base URL is ${url}. Posts and images here are not real.`);
    }
  }

  await app.listen(env.API_PORT, env.API_HOST);
}

void bootstrap();
