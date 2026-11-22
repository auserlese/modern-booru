import "reflect-metadata";

import { Test } from "@nestjs/testing";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { healthResponseSchema } from "@nocturne/schemas";
import { afterEach, describe, expect, it } from "vitest";

import { AppModule } from "../app.module";
import { configureApp } from "../configure-app";
import { ENV } from "../config/tokens";
import { PG_POOL } from "../db/tokens";
import { REDIS } from "../redis/tokens";

const env = {
  API_HOST: "127.0.0.1",
  API_PORT: 0,
  DATABASE_URL: "postgres://unused",
  REDIS_URL: "redis://unused",
  CORS_ORIGINS: [],
};

async function createApp(deps: { postgresUp: boolean; redisUp: boolean }) {
  const pool = {
    query: () => (deps.postgresUp ? Promise.resolve() : Promise.reject(new Error("down"))),
    end: () => Promise.resolve(),
  };
  const redis = {
    ping: () => (deps.redisUp ? Promise.resolve("PONG") : Promise.reject(new Error("down"))),
    disconnect: () => undefined,
  };

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(PG_POOL)
    .useValue(pool)
    .overrideProvider(REDIS)
    .useValue(redis)
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return app;
}

describe("GET /health", () => {
  let app: NestFastifyApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it("reports ok when every service answers", async () => {
    app = await createApp({ postgresUp: true, redisUp: true });

    const response = await app.inject({ method: "GET", url: "/health" });
    const body = healthResponseSchema.parse(response.json());

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.services).toEqual({ postgres: "up", redis: "up" });
  });

  it("reports degraded and names the service that is down", async () => {
    app = await createApp({ postgresUp: true, redisUp: false });

    const response = await app.inject({ method: "GET", url: "/health" });
    const body = healthResponseSchema.parse(response.json());

    expect(body.status).toBe("degraded");
    expect(body.services).toEqual({ postgres: "up", redis: "down" });
  });
});

describe("GET /openapi.json", () => {
  let app: NestFastifyApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it("serves a document that describes /health", async () => {
    app = await createApp({ postgresUp: true, redisUp: true });

    const response = await app.inject({ method: "GET", url: "/openapi.json" });
    const document = response.json<{ openapi: string; paths: Record<string, unknown> }>();

    expect(response.statusCode).toBe(200);
    expect(document.openapi).toMatch(/^3\./);
    expect(Object.keys(document.paths)).toContain("/health");
  });
});
