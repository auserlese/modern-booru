import "reflect-metadata";

import { writeFile } from "node:fs/promises";

import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";

import { AppModule } from "../src/app.module";
import { settingOverrides } from "../src/config/env";
import { OPENAPI_PATH, configureApp } from "../src/configure-app";

// The connections are lazy, so the spec can be read without Postgres or Redis running.
process.env.DATABASE_URL ??= "postgres://unused";
process.env.REDIS_URL ??= "redis://unused";
process.env.IMAGOR_SECRET ??= "unused-by-the-dump-0000";
settingOverrides.WRITEBACK_WORKER = false;
settingOverrides.STORYBOARD_WORKER = false;
process.env.FOLLOW_WORKER ??= "false";
process.env.HISTORY_WORKER ??= "false";
process.env.CATALOG_WORKER ??= "false";
process.env.LOG_LEVEL ??= "silent";
process.env.AUTH_SECRET ??= "unused-by-the-dump-00000000000000000000";

const target = new URL("../openapi.json", import.meta.url);

async function dump() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    logger: false,
  });

  try {
    await configureApp(app, { CORS_ORIGINS: [], NODE_ENV: "development", OPENAPI_ENABLED: true });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Read the spec through the route, so the file is exactly what the server serves.
    const response = await app.inject({ method: "GET", url: `/${OPENAPI_PATH}` });
    const document: unknown = response.json();

    await writeFile(target, `${JSON.stringify(document, null, 2)}\n`);
  } finally {
    await app.close();
  }
}

void dump();
