import "reflect-metadata";

import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";

import { AppModule } from "../src/app.module";
import type { Env } from "../src/config/env";
import { ENV } from "../src/config/tokens";
import { configureApp } from "../src/configure-app";
import { PG_POOL } from "../src/db/tokens";
import { REDIS } from "../src/redis/tokens";
import { MemoryCacheStore, UpstreamCache } from "../src/sources/cache";
import { MemoryBucketStore } from "../src/sources/limits/bucket-store";
import { RateLimiter } from "../src/sources/limits/rate-limiter";
import { RATE_LIMITER, UPSTREAM_CACHE } from "../src/sources/tokens";
import { testEnv } from "./test-env";

/** The whole app against a fake upstream, with in-memory stand-ins for Postgres, Redis and the rate limiter. */
export async function createTestApp(
  overrides: Partial<Env> = {}
): Promise<{ app: NestFastifyApplication; env: Env }> {
  const env = testEnv(overrides);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(PG_POOL)
    .useValue({ query: () => Promise.resolve(), end: () => Promise.resolve() })
    .overrideProvider(REDIS)
    .useValue({ ping: () => Promise.resolve("PONG"), disconnect: () => undefined })
    .overrideProvider(UPSTREAM_CACHE)
    .useValue(new UpstreamCache(new MemoryCacheStore()))
    .overrideProvider(RATE_LIMITER)
    .useValue(
      new RateLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      })
    )
    .compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());

  configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return { app, env };
}
