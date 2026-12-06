import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { parseEnv } from "./config/env";
import { quietFramework } from "./platform/logging/quiet-framework";
import { PostHogService } from "./platform/analytics/posthog.service";
import { logProcessFailures, shutDownOnSignal } from "./platform/shutdown";

// The Follow, history import and Catalog refresh workers on their own, for deployments that run them apart from the API (set FOLLOW_WORKER=false,
// HISTORY_WORKER=false and CATALOG_WORKER=false on the API then). The write-back and storyboard workers always run in the API; a second copy here only shares their load.
// It boots the same modules but never listens on a port.
process.env.FOLLOW_WORKER = "true";
process.env.HISTORY_WORKER = "true";
process.env.CATALOG_WORKER = "true";

async function bootstrap() {
  let env;

  try {
    env = parseEnv(process.env);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);

  app.useLogger(quietFramework(logger));
  logProcessFailures(logger, (error) => app.get(PostHogService).captureFatal(error));
  shutDownOnSignal(app, env.SHUTDOWN_TIMEOUT_SECONDS, logger);
  logger.log("workers running", "Worker");
}

void bootstrap();
