import { afterEach, describe, expect, it } from "vitest";

import { createTestRedis, type TestRedis } from "../../test/test-redis";
import { BullStoryboardQueue, RETRY_FAILED_AFTER_MS } from "./queue";

let redis: TestRedis | undefined;
const queues: BullStoryboardQueue[] = [];
const request = {
  source: "danbooru" as const,
  url: "https://cdn.donmai.us/a.webm",
  key: "storyboards/v1/danbooru/1-9.jpg",
};

afterEach(async () => {
  await Promise.all(queues.splice(0).map((queue) => queue.onApplicationShutdown()));
  await redis?.clear();
  redis = undefined;
});

function start(build: () => Promise<unknown>, now?: () => number) {
  redis ??= createTestRedis();

  const queue = new BullStoryboardQueue(
    { redisUrl: redis.url, worker: true, prefix: redis.prefix, ...(now ? { now } : {}) },
    {
      build: () =>
        build().then(() => ({ tile: { width: 1, height: 1 }, columns: 1, count: 1, interval: 1 })),
    }
  );

  queues.push(queue);

  return queue;
}

const until = async (done: () => Promise<boolean>) => {
  const deadline = Date.now() + 8000;

  // oxlint-disable-next-line no-await-in-loop
  while (!(await done()) && Date.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};

describe("BullStoryboardQueue", () => {
  it("runs one build per key however often it is asked, and forgets it once done", async () => {
    let builds = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queue = start(async () => {
      builds += 1;
      await gate;
    });

    expect(await queue.state(request.key)).toBe("none");
    await queue.enqueue(request);
    await queue.enqueue(request);
    queue.onApplicationBootstrap();

    expect(await queue.state(request.key)).toBe("queued");
    await until(() => Promise.resolve(builds > 0));
    await queue.enqueue(request);
    release?.();
    await until(async () => (await queue.state(request.key)) === "none");

    expect(builds).toBe(1);
  });

  it("reports a failed build as failed for an hour, then lets the next ask build again", async () => {
    let clock = Date.now();
    const queue = start(
      () => Promise.reject(new Error("ffmpeg failed")),
      () => clock
    );

    await queue.enqueue(request);
    queue.onApplicationBootstrap();
    await until(async () => (await queue.state(request.key)) === "failed");

    expect(await queue.state(request.key)).toBe("failed");
    await queue.enqueue(request);
    expect(await queue.state(request.key)).toBe("failed");

    clock += RETRY_FAILED_AFTER_MS + 1000;

    expect(await queue.state(request.key)).toBe("none");
  });
});
