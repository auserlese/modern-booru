import { Controller, Inject, Logger, Post } from "@nestjs/common";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterEach, describe, expect, it } from "vitest";

import { LogSink } from "../../test/log-sink";
import { createPlatformApp } from "../../test/platform-app";
import { createTestRedis, type TestRedis } from "../../test/test-redis";
import { BullWritebackQueue } from "../writeback/writeback-queue";
import { RequestContext } from "./request-context";

const redis: TestRedis = createTestRedis();
const sink = new LogSink();
let queue: BullWritebackQueue | undefined;
let app: NestFastifyApplication | undefined;

@Controller("enqueue")
class EnqueueController {
  constructor(@Inject(RequestContext) context: RequestContext) {
    queue = new BullWritebackQueue(
      { redisUrl: redis.url, worker: true, maxAttempts: 1, backoffMs: 10, prefix: redis.prefix, context },
      {
        run: () => {
          new Logger("Writeback").log("pushing to the Source");

          return Promise.resolve();
        },
      }
    );
    queue.onApplicationBootstrap();
  }

  @Post()
  async enqueue() {
    await queue?.enqueue({ accountId: "a", postId: "danbooru:1", kind: "favorite", credentialSession: null });

    return { queued: true };
  }
}

afterEach(async () => {
  await app?.close();
  await queue?.onApplicationShutdown();
  await redis.clear();
});

async function until(condition: () => boolean, ms = 5000) {
  const deadline = Date.now() + ms;

  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error("timed out waiting");
    }

    // oxlint-disable-next-line no-await-in-loop
    await new Promise((done) => setTimeout(done, 25));
  }
}

describe("request id in a queued job", () => {
  it("ties the worker's log line to the request that queued the push", async () => {
    app = await createPlatformApp([EnqueueController], { LOG_LEVEL: "info" }, sink);

    await app.inject({ method: "POST", url: "/enqueue", headers: { "x-request-id": "req-from-the-browser" } });
    await until(() => sink.lines.some((line) => line.msg === "pushing to the Source"));

    expect(sink.lines.find((line) => line.msg === "pushing to the Source")).toMatchObject({
      context: "Writeback",
      reqId: "req-from-the-browser",
    });
  });
});
