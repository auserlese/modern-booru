import "reflect-metadata";

import { Test } from "@nestjs/testing";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { healthResponseSchema } from "@unibooru/schemas";
import { createServer, type Server } from "node:http";

import { afterEach, describe, expect, it } from "vitest";

import { AppModule } from "../../app.module";
import { configureApp, createAdapter } from "../../configure-app";
import { MemoryCatalogScheduler } from "../../catalog/catalog-scheduler";
import { CATALOG_SCHEDULER } from "../../catalog/tokens";
import { ENV } from "../../config/tokens";
import { PG_POOL } from "../../db/tokens";
import { MemoryFollowScheduler } from "../../follows/follow-scheduler";
import { FOLLOW_SCHEDULER } from "../../follows/tokens";
import { MemoryHistoryScheduler } from "../../history/history-scheduler";
import { HISTORY_SCHEDULER } from "../../history/tokens";
import { REDIS } from "../../redis/tokens";
import { WRITEBACK_QUEUE } from "../../writeback/jobs";
import { MemoryWritebackQueue } from "../../writeback/writeback-queue";
import { QueueMonitor } from "../queue-monitor";
import type { Env } from "../../config/env";
import { testEnv } from "../../../test/test-env";

async function createApp(deps: { postgresUp: boolean; redisUp: boolean }, overrides: Partial<Env> = {}) {
  const env = testEnv(overrides);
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
    .overrideProvider(WRITEBACK_QUEUE)
    .useValue(new MemoryWritebackQueue())
    .overrideProvider(FOLLOW_SCHEDULER)
    .useValue(new MemoryFollowScheduler())
    .overrideProvider(HISTORY_SCHEDULER)
    .useValue(new MemoryHistoryScheduler())
    .overrideProvider(CATALOG_SCHEDULER)
    .useValue(new MemoryCatalogScheduler())
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));
  await configureApp(app, env);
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

describe("GET /health/live and /health/ready", () => {
  let app: NestFastifyApplication | undefined;
  let imagor: Server | undefined;

  afterEach(async () => {
    await app?.close();
    await new Promise((done) => (imagor ? imagor.close(done) : done(undefined)));
    imagor = undefined;
  });

  async function fakeImagor(status: number) {
    imagor = createServer((_request, response) => {
      response.statusCode = status;
      response.end("ok");
    });
    await new Promise<void>((done) => imagor?.listen(0, "127.0.0.1", done));

    const address = imagor.address();

    return `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/healthcheck`;
  }

  it("is ready when every dependency answers, and skips imagor when no URL is set", async () => {
    app = await createApp({ postgresUp: true, redisUp: true });

    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "ok", info: { postgres: { status: "up" }, redis: { status: "up" }, queues: { status: "up" } } });
    expect(Object.keys(response.json<{ info: object }>().info)).not.toContain("imagor");
  });

  it("is not ready, and names the dependency, when Postgres is down", async () => {
    app = await createApp({ postgresUp: false, redisUp: true });

    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ status: "error", error: { postgres: { status: "down" } }, info: { redis: { status: "up" } } });
  });

  it("is not ready when Redis is down, and does not touch the queues behind it", async () => {
    app = await createApp({ postgresUp: true, redisUp: false });
    let touched = false;

    app.get(QueueMonitor).watch({
      name: "probe",
      counts: () => {
        touched = true;

        return Promise.resolve({});
      },
    });

    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { redis: { status: "down" }, queues: { status: "down" } } });
    expect(touched).toBe(false);
  });

  it("is not ready when a queue cannot be read", async () => {
    app = await createApp({ postgresUp: true, redisUp: true });
    app.get(QueueMonitor).watch({ name: "writeback", counts: () => Promise.reject(new Error("READONLY redis://u:secret@host")) });

    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { queues: { status: "down", message: "unreachable" } } });
    expect(response.body).not.toContain("secret");
  });

  it("checks imagor when it is configured", async () => {
    const up = await fakeImagor(200);

    app = await createApp({ postgresUp: true, redisUp: true }, { IMAGOR_HEALTH_URL: up });
    expect((await app.inject({ method: "GET", url: "/health/ready" })).json()).toMatchObject({ info: { imagor: { status: "up" } } });
    await app.close();
    await new Promise((done) => imagor?.close(done));

    const failing = await fakeImagor(500);

    app = await createApp({ postgresUp: true, redisUp: true }, { IMAGOR_HEALTH_URL: failing });

    const response = await app.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ error: { imagor: { status: "down" } } });
  });

  it("stays live while a dependency is down, and /health still answers 200 as a summary", async () => {
    app = await createApp({ postgresUp: false, redisUp: false });

    expect((await app.inject({ method: "GET", url: "/health/live" })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
  });

  it("keeps the probes out of the OpenAPI document", async () => {
    app = await createApp({ postgresUp: true, redisUp: true });

    const paths = Object.keys((await app.inject({ method: "GET", url: "/openapi.json" })).json<{ paths: object }>().paths);

    expect(paths).toContain("/health");
    expect(paths).not.toContain("/health/ready");
  });
});
