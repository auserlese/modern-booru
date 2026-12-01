import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";
import { parseEnv } from "./config/env";
import { quietFramework } from "./platform/logging/quiet-framework";
import { logProcessFailures, shutDownOnSignal } from "./platform/shutdown";

// The write-back, Follow, history import, Catalog refresh and storyboard workers on their own, for deployments that run it apart from the API (set WRITEBACK_WORKER=false,
// FOLLOW_WORKER=false, HISTORY_WORKER=false, CATALOG_WORKER=false and STORYBOARD_WORKER=false on the API then). It boots the same modules but never listens on a port.
process.env.WRITEBACK_WORKER = "true";
process.env.FOLLOW_WORKER = "true";
process.env.HISTORY_WORKER = "true";
process.env.CATALOG_WORKER = "true";
process.env.STORYBOARD_WORKER = "true";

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
  logProcessFailures(logger);
  shutDownOnSignal(app, env.SHUTDOWN_TIMEOUT_SECONDS, logger);
  logger.log("workers running", "Worker");
}

void bootstrap();
