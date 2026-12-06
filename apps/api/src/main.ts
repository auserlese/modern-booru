import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { PolicyStore } from "./authz/policy-store";
import { ENV } from "./config/tokens";
import { type Env, parseEnv } from "./config/env";
import { configureApp, createAdapter } from "./configure-app";
import { quietFramework } from "./platform/logging/quiet-framework";
import { PostHogService } from "./platform/analytics/posthog.service";
import { logProcessFailures, shutDownOnSignal } from "./platform/shutdown";
import { nonDefaultUpstreams } from "./sources/server-config";

async function bootstrap() {
  // Read before Nest starts, so a bad variable is one readable message and an exit code, not a stack trace from inside the container.
  let early: Env;

  try {
    early = parseEnv(process.env);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }

  // bufferLogs holds Nest's startup lines until pino is the logger, so they come out as JSON like the rest.
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, createAdapter(early), { bufferLogs: true });
  const logger = app.get(Logger);

  app.useLogger(quietFramework(logger));
  logProcessFailures(logger, (error) => app.get(PostHogService).captureFatal(error));
  shutDownOnSignal(app, early.SHUTDOWN_TIMEOUT_SECONDS, logger);

  const env = app.get<Env>(ENV);

  await configureApp(app, env);

  // A role or grant naming a permission the code no longer has would silently mean nothing; refuse to run with one.
  const orphans = await app.get(PolicyStore).orphans();

  if (orphans.length > 0) {
    logger.error(`Policy rows name permissions outside the catalog: ${orphans.join(", ")}. Remove them or add a migration.`, "Bootstrap");
    process.exit(1);
  }

  // Their images are synthetic and their posts are not real: loud, so nobody mistakes this server for the real one.
  if (env.NODE_ENV !== "production") {
    for (const { source, url } of nonDefaultUpstreams(env)) {
      logger.warn(`${source} is NOT the real site: its base URL is ${url}. Posts and images here are not real.`, "Upstreams");
    }
  }

  await app.listen(env.API_PORT, env.API_HOST);
  logger.log(`listening on ${env.API_HOST}:${env.API_PORT} (${env.NODE_ENV})`, "Bootstrap");
}

void bootstrap();
