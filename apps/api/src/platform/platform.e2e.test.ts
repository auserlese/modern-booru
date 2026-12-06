import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Logger } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { LogSink } from "../../test/log-sink";
import type { Env } from "../config/env";

const SECRET = "s3cr3t-value-123";

let app: NestFastifyApplication | undefined;

// nestjs-pino keeps one root logger per process, so every app in this file writes to the stream of the first one.
const sink = new LogSink();

beforeEach(() => {
  sink.reset();
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function start(overrides: Partial<Env> = {}) {
  const created = await createTestApp({ LOG_LEVEL: "info", ...overrides }, { logStream: sink });

  app = created.app;

  return { app: created.app, sink };
}

describe("request id", () => {
  it("echoes an id the caller sent and logs the request under it", async () => {
    const { app: server } = await start();

    const response = await server.inject({ method: "GET", url: "/sources", headers: { "x-request-id": "trace-abc.123" } });

    expect(response.headers["x-request-id"]).toBe("trace-abc.123");
    expect(sink.lines).toContainEqual(expect.objectContaining({ msg: "request completed", reqId: "trace-abc.123" }));
  });

  it("makes one up when there is none or it is malformed, and echoes that", async () => {
    const { app: server } = await start();

    const none = await server.inject({ method: "GET", url: "/sources" });
    const bad = await server.inject({ method: "GET", url: "/sources", headers: { "x-request-id": "no spaces allowed" } });

    expect(none.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(bad.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("puts it in the body of an error answer", async () => {
    const { app: server } = await start();

    const response = await server.inject({ method: "GET", url: "/nope", headers: { "x-request-id": "req-404" } });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ status: 404, title: "Not Found", requestId: "req-404" });
  });

  it("is on the log lines of code that runs inside a request", async () => {
    const { app: server } = await start();

    await server.inject({ method: "GET", url: "/posts?sources=nonexistent", headers: { "x-request-id": "req-ctx" } });

    for (const line of sink.lines) {
      expect(line.reqId ?? "req-ctx").toBe("req-ctx");
    }
  });
});

describe("log redaction", () => {
  it("never writes a key from the query, a cookie, an Authorization header or a body", async () => {
    const { app: server } = await start();

    await server.inject({
      method: "GET",
      url: `/sources?api_key=${SECRET}&login=someone&password=${SECRET}&page=1`,
      headers: { cookie: `unibooru_cred=${SECRET}; theme=dark`, authorization: `Bearer ${SECRET}` },
    });
    await server.inject({
      method: "POST",
      url: "/preferences",
      headers: { "content-type": "application/json", cookie: `unibooru_cred=${SECRET}` },
      payload: JSON.stringify({ password: SECRET, apiKey: SECRET }),
    });

    expect(sink.lines.length).toBeGreaterThan(0);
    expect(sink.text).not.toContain(SECRET);
    expect(sink.text).not.toContain("someone");
    expect(sink.text).toContain("page=1");
  });

  it("masks a secret in an object or a message a service logs", async () => {
    await start();
    const log = new Logger("Test");

    log.warn({ msg: "fetch failed", headers: { cookie: `unibooru_cred=${SECRET}`, authorization: SECRET }, apiKey: SECRET });
    log.error(`calling https://gelbooru.com/index.php?api_key=${SECRET}&user_id=1`);

    expect(sink.text).toContain("fetch failed");
    expect(sink.text).not.toContain(SECRET);
  });
});

describe("request logging", () => {
  it("logs a 4xx at warn and leaves the health probes out", async () => {
    const { app: server } = await start();

    await server.inject({ method: "GET", url: "/health/live" });
    await server.inject({ method: "GET", url: "/nope" });

    const completed = sink.lines.filter((line) => line.msg === "request completed" || line.msg === "request failed");

    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: "warn", res: { statusCode: 404 } });
  });
});

describe("baseline rate limit", () => {
  it("answers 429 with Retry-After past the per-address limit, and never limits probes", async () => {
    const { app: server } = await start({ GLOBAL_RATE_LIMIT_PER_MINUTE: 3 });
    const statuses: number[] = [];

    for (let i = 0; i < 5; i += 1) {
      // oxlint-disable-next-line no-await-in-loop
      statuses.push((await server.inject({ method: "GET", url: "/sources" })).statusCode);
    }

    const limited = await server.inject({ method: "GET", url: "/sources" });
    const probe = await server.inject({ method: "GET", url: "/health/live" });

    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(limited.json()).toMatchObject({ code: "too_many_requests", status: 429 });
    expect(probe.statusCode).toBe(200);
  });
});

describe("metrics", () => {
  const token = "metrics-token-0123456789";

  it("is off (404) until a token is configured", async () => {
    const { app: server } = await start();

    expect((await server.inject({ method: "GET", url: "/metrics" })).statusCode).toBe(404);
  });

  it("wants the bearer token", async () => {
    const { app: server } = await start({ METRICS_TOKEN: token });

    expect((await server.inject({ method: "GET", url: "/metrics" })).statusCode).toBe(401);
    expect((await server.inject({ method: "GET", url: "/metrics", headers: { authorization: "Bearer wrong-token-0123456789" } })).statusCode).toBe(401);
    expect((await server.inject({ method: "GET", url: "/metrics", headers: { authorization: token } })).statusCode).toBe(401);
  });

  it("serves the text format with route-pattern labels, and is not in the OpenAPI document", async () => {
    const { app: server } = await start({ METRICS_TOKEN: token });

    await server.inject({ method: "GET", url: "/posts/danbooru:123" });
    const response = await server.inject({ method: "GET", url: "/metrics", headers: { authorization: `Bearer ${token}` } });
    const spec = await server.inject({ method: "GET", url: "/openapi.json" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/plain");
    expect(response.body).toContain("# TYPE http_request_duration_seconds histogram");
    expect(response.body).toMatch(/http_request_duration_seconds_count\{method="GET",route="\/posts\/:id",status="\d+"\}/);
    expect(response.body).not.toContain("danbooru:123");
    expect(response.body).toContain("process_cpu_user_seconds_total");
    expect(Object.keys(spec.json<{ paths: object }>().paths)).not.toContain("/metrics");
  });
});

describe("hardening", () => {
  it("sends API security headers and no HSTS", async () => {
    const { app: server } = await start();

    const { headers } = await server.inject({ method: "GET", url: "/sources" });

    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain("default-src 'none'");
    expect(headers["x-frame-options"]).toBeDefined();
    expect(headers["strict-transport-security"]).toBeUndefined();
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  it("answers CORS only to a listed origin", async () => {
    const { app: server } = await start({ CORS_ORIGINS: ["https://booru.example.org"] });
    const ask = (origin: string) =>
      server.inject({ method: "GET", url: "/sources", headers: { origin } }).then((response) => response.headers["access-control-allow-origin"]);

    expect(await ask("https://booru.example.org")).toBe("https://booru.example.org");
    expect(await ask("https://evil.example.org")).toBeUndefined();
  });

  it("sends no CORS headers at all when no origin is listed", async () => {
    const { app: server } = await start();

    const { headers } = await server.inject({ method: "GET", url: "/sources", headers: { origin: "https://evil.example.org" } });

    expect(headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("refuses a body over the limit with 413", async () => {
    const { app: server } = await start({ BODY_LIMIT_BYTES: 2048 });

    const response = await server.inject({
      method: "POST",
      url: "/preferences",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ filler: "x".repeat(4096) }),
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toMatchObject({ status: 413, title: "Payload Too Large" });
  });

  it("does not serve the OpenAPI document in production unless asked", async () => {
    const off = await start({ NODE_ENV: "production", OPENAPI_ENABLED: undefined });

    expect((await off.app.inject({ method: "GET", url: "/openapi.json" })).statusCode).toBe(404);
    await app?.close();

    const on = await start({ NODE_ENV: "production", OPENAPI_ENABLED: true });

    expect((await on.app.inject({ method: "GET", url: "/openapi.json" })).statusCode).toBe(200);
  });

  it("serves the docs UI with a CSP that lets its own scripts run, and only in production when the document is on", async () => {
    const off = await start({ NODE_ENV: "production", OPENAPI_ENABLED: undefined });

    expect((await off.app.inject({ method: "GET", url: "/docs" })).statusCode).toBe(404);
    await app?.close();

    const on = await start({ NODE_ENV: "production", OPENAPI_ENABLED: true });
    const page = await on.app.inject({ method: "GET", url: "/docs/" });

    expect(page.statusCode).toBe(200);
    expect(page.headers["content-type"]).toContain("text/html");
    expect(page.headers["content-security-policy"]).toContain("script-src 'self'");
    const redirect = await on.app.inject({ method: "GET", url: "/docs" });

    expect(redirect.statusCode).toBe(301);
    expect(redirect.headers.location).toBe("docs/");
  });
});
