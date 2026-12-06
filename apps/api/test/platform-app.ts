import "reflect-metadata";

import { Global, type Type, Module } from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { Logger } from "nestjs-pino";
import type { DestinationStream } from "pino";
import { ZodValidationPipe } from "nestjs-zod";

import type { Env } from "../src/config/env";
import { ENV } from "../src/config/tokens";
import { configureApp, createAdapter } from "../src/configure-app";
import { PostHogModule } from "../src/platform/analytics/posthog.module";
import { AllExceptionsFilter } from "../src/platform/errors/all-exceptions.filter";
import { LOG_STREAM, LoggingModule } from "../src/platform/logging/logging.module";
import { MetricsModule } from "../src/platform/metrics/metrics.module";
import { SecurityModule } from "../src/platform/security/security.module";
import { testEnv } from "./test-env";

/**
 * Only the platform (logging, errors, metrics, timeout) around controllers a test brings, so it can make them
 * fail, stall or leak in ways the real routes should not.
 */
export async function createPlatformApp(
  controllers: Type[],
  overrides: Partial<Env> = {},
  logStream?: DestinationStream
): Promise<NestFastifyApplication> {
  const env = testEnv(overrides);

  @Global()
  @Module({ providers: [{ provide: ENV, useValue: env }], exports: [ENV] })
  // oxlint-disable-next-line typescript/no-extraneous-class
  class EnvModule {}

  @Module({
    imports: [EnvModule, PostHogModule, LoggingModule, MetricsModule, SecurityModule],
    controllers,
    providers: [
      { provide: APP_FILTER, useClass: AllExceptionsFilter },
      { provide: APP_PIPE, useClass: ZodValidationPipe },
    ],
  })
  // oxlint-disable-next-line typescript/no-extraneous-class
  class PlatformTestModule {}

  const moduleRef = await Test.createTestingModule({ imports: [PlatformTestModule] })
    .overrideProvider(LOG_STREAM)
    .useValue(logStream)
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));

  app.useLogger(app.get(Logger));
  await configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return app;
}
