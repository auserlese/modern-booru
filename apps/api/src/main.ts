import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";

import { AppModule } from "./app.module";
import { ENV } from "./config/tokens";
import type { Env } from "./config/env";
import { configureApp } from "./configure-app";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  const env = app.get<Env>(ENV);

  configureApp(app, env);

  await app.listen(env.API_PORT, env.API_HOST);
}

void bootstrap();
