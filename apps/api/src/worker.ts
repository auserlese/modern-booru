import "reflect-metadata";

import { NestFactory } from "@nestjs/core";

import { AppModule } from "./app.module";
import { RedactingLogger } from "./logging/redacting-logger";

// The write-back worker on its own, for deployments that run it apart from the API (set WRITEBACK_WORKER=false
// on the API then). It boots the same modules but never listens on a port.
process.env.WRITEBACK_WORKER = "true";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: new RedactingLogger() });

  app.enableShutdownHooks();
}

void bootstrap();
