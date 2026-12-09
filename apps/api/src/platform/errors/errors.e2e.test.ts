import { BadRequestException, Body, Controller, ForbiddenException, Get, Post } from "@nestjs/common";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createZodDto } from "nestjs-zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createPlatformApp } from "../../../test/platform-app";
import { LogSink } from "../../../test/log-sink";
import { PostHogService } from "../analytics/posthog.service";
import { SourceError } from "../../sources/errors";
import { NoRequestTimeout } from "../security/request-timeout";

class NameDto extends createZodDto(z.object({ name: z.string().min(3), age: z.number().int() })) {}

const INTERNAL = "connect ECONNREFUSED postgres://unibooru:hunter2@10.0.0.5:5432/unibooru";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

@Controller("boom")
class BoomController {
  @Get("crash")
  crash() {
    throw new Error(INTERNAL);
  }

  @Get("forbidden")
  forbidden() {
    throw new ForbiddenException("Only the owner may do this.");
  }

  @Get("bad")
  bad() {
    throw new BadRequestException("The cursor is not valid.");
  }

  @Get("limited")
  limited() {
    throw new SourceError("upstream_rate_limited", "The Source is rate limiting us; try again shortly.", { retryAfterSeconds: 7 });
  }

  @Get("slow-source")
  slowSource() {
    throw new SourceError("upstream_timeout", "The Source took too long to answer.");
  }

  @Post("validate")
  validate(@Body() body: NameDto) {
    return body;
  }

  @Get("stall")
  async stall() {
    await pause(400);

    return { late: true };
  }

  @NoRequestTimeout()
  @Get("stream")
  async stream() {
    await pause(400);

    return { done: true };
  }
}

// nestjs-pino keeps one root logger per process, so one sink for the file.
const sink = new LogSink();
let app: NestFastifyApplication | undefined;

beforeEach(() => {
  sink.reset();
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe("error tracking", () => {
  it("reports an unhandled 5xx with the caller's ids and leaves 4xx alone", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    const report = vi.spyOn(app.get(PostHogService), "captureFailure").mockImplementation(() => undefined);

    await app.inject({ method: "GET", url: "/boom/forbidden" });
    await app.inject({ method: "GET", url: "/boom/bad" });
    expect(report).not.toHaveBeenCalled();

    await app.inject({
      method: "GET",
      url: "/boom/crash",
      headers: { "x-request-id": "req-ph", "x-posthog-distinct-id": "browser-1", "x-posthog-session-id": "session-1" },
    });

    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0]?.[1]).toMatchObject({
      browserId: "browser-1",
      sessionId: "session-1",
      properties: { $request_method: "GET", $current_url: "/boom/crash", $response_status_code: 500, requestId: "req-ph" },
    });
    expect(report.mock.calls[0]?.[1]).not.toHaveProperty("accountId");
  });

  it("does not report a Source that took too long, and logs it at warn", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    const report = vi.spyOn(app.get(PostHogService), "captureFailure").mockImplementation(() => undefined);
    const response = await app.inject({ method: "GET", url: "/boom/slow-source" });

    expect(response.statusCode).toBe(504);
    expect(response.json()).toMatchObject({ code: "upstream_timeout", message: "The Source took too long to answer." });
    expect(report).not.toHaveBeenCalled();
    expect(sink.lines.filter((line) => line.context === "Http")).toMatchObject([{ level: "warn", code: "upstream_timeout" }]);
  });
});

describe("error answers", () => {
  it("hides a 5xx's own words in production, keeps the stack in the log and the request id in both", async () => {
    app = await createPlatformApp([BoomController], { NODE_ENV: "production", LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "GET", url: "/boom/crash", headers: { "x-request-id": "req-500" } });
    const body = response.json<Record<string, unknown>>();

    expect(response.statusCode).toBe(500);
    expect(response.headers["content-type"]).toContain("application/problem+json");
    expect(body).toMatchObject({ type: "about:blank", title: "Internal Server Error", status: 500, requestId: "req-500" });
    expect(response.body).not.toContain("hunter2");
    expect(response.body).not.toContain("ECONNREFUSED");
    expect(response.body).not.toContain("    at ");
    expect(Object.keys(body)).not.toContain("stack");

    const logged = sink.lines.find((line) => line.msg === "unhandled error");

    expect(logged).toMatchObject({ level: "error", reqId: "req-500", status: 500 });
    expect(JSON.stringify(logged)).toContain("ECONNREFUSED");
    expect(JSON.stringify(logged)).toContain("    at ");
    expect(sink.text).not.toContain("hunter2");
  });

  it("outside production tells the developer what failed, still without a stack in the body", async () => {
    app = await createPlatformApp([BoomController], { NODE_ENV: "development", LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "GET", url: "/boom/crash" });

    expect(response.json<{ detail: string }>().detail).toContain("ECONNREFUSED");
    expect(response.body).not.toContain("    at ");
  });

  it("names the fields that failed validation", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "POST", url: "/boom/validate", payload: { name: "ab", age: 1.5 } });
    const body = response.json<{ errors: { path: string; message: string }[] }>();

    expect(response.statusCode).toBe(400);
    expect(body).toMatchObject({ title: "Bad Request", status: 400, message: "The request did not pass validation." });
    expect(body.errors.map((error) => error.path).toSorted()).toEqual(["age", "name"]);
  });

  it("keeps an upstream 429 as it was: code, retryAfterSeconds and Retry-After", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "GET", url: "/boom/limited" });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("7");
    expect(response.json()).toMatchObject({
      code: "upstream_rate_limited",
      message: "The Source is rate limiting us; try again shortly.",
      retryAfterSeconds: 7,
      status: 429,
    });
  });

  it("maps HTTP exceptions to their status, with a code the UI knows where there is one", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    const forbidden = await app.inject({ method: "GET", url: "/boom/forbidden" });
    const bad = await app.inject({ method: "GET", url: "/boom/bad" });

    expect(forbidden.json()).toMatchObject({ status: 403, code: "forbidden", message: "Only the owner may do this." });
    expect(bad.json()).toMatchObject({ status: 400, message: "The cursor is not valid." });
  });

  it("logs a 4xx without a stack and a 5xx as error", async () => {
    app = await createPlatformApp([BoomController], { LOG_LEVEL: "info" }, sink);

    await app.inject({ method: "GET", url: "/boom/forbidden" });
    await app.inject({ method: "GET", url: "/boom/crash" });

    const filtered = sink.lines.filter((line) => line.context === "Http");

    expect(filtered.map((line) => line.level)).toEqual(["info", "error"]);
    expect(JSON.stringify(filtered[0])).not.toContain("    at ");
  });
});

describe("request timeout", () => {
  it("answers 504 for a handler that outlives REQUEST_TIMEOUT_MS", async () => {
    app = await createPlatformApp([BoomController], { REQUEST_TIMEOUT_MS: 100, LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "GET", url: "/boom/stall" });

    expect(response.statusCode).toBe(504);
    expect(response.json()).toMatchObject({ status: 504, title: "Gateway Timeout" });
  });

  it("leaves a route marked NoRequestTimeout alone", async () => {
    app = await createPlatformApp([BoomController], { REQUEST_TIMEOUT_MS: 100, LOG_LEVEL: "info" }, sink);

    const response = await app.inject({ method: "GET", url: "/boom/stream" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ done: true });
  });
});
