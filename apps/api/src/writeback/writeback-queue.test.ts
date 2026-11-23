import { afterEach, describe, expect, it } from "vitest";

import { createTestRedis, type TestRedis } from "../../test/test-redis";
import { PushFailed, type WritebackJob } from "./jobs";
import { BullWritebackQueue } from "./writeback-queue";
import type { WritebackRunner } from "./writeback-runner";

const job: WritebackJob = { accountId: "a", postId: "danbooru:1", kind: "favorite", credentialSession: null };

let queue: BullWritebackQueue | undefined;
let redis: TestRedis | undefined;

afterEach(async () => {
  await queue?.onApplicationShutdown();
  queue = undefined;
  await redis?.clear();
  redis = undefined;
});

async function until(condition: () => boolean | Promise<boolean>, ms = 8000) {
  const deadline = Date.now() + ms;

  while (!(await condition())) {
    if (Date.now() > deadline) {
      throw new Error("timed out waiting");
    }

    // oxlint-disable-next-line no-await-in-loop
    await new Promise((done) => setTimeout(done, 25));
  }
}

function start(run: WritebackRunner["run"], maxAttempts = 3) {
  redis ??= createTestRedis();
  queue = new BullWritebackQueue(
    { redisUrl: redis.url, worker: true, maxAttempts, backoffMs: 20, prefix: redis.prefix },
    { run }
  );
  queue.onApplicationBootstrap();

  return queue;
}

describe("BullWritebackQueue on Redis", () => {
  it("retries a retryable failure with the attempt number and then completes", async () => {
    const attempts: number[] = [];
    const bull = start((_job, { attempt }) => {
      attempts.push(attempt);

      return attempt < 3 ? Promise.reject(new PushFailed("down", true)) : Promise.resolve();
    });

    await bull.enqueue(job);
    await until(() => attempts.length === 3);

    expect(attempts).toEqual([1, 2, 3]);
    expect(await bull.deadLetters()).toEqual([]);
  });

  it("keeps a job that ran out of attempts as a dead letter", async () => {
    const attempts: number[] = [];
    const bull = start((_job, { attempt, maxAttempts }) => {
      attempts.push(attempt);

      return Promise.reject(new PushFailed("down", attempt < maxAttempts));
    });

    await bull.enqueue(job);
    await until(async () => (await bull.deadLetters()).length === 1);

    expect(attempts).toEqual([1, 2, 3]);
    expect(await bull.deadLetters()).toEqual([job]);
  });

  it("does not retry a failure that cannot be cured", async () => {
    const attempts: number[] = [];
    const bull = start((_job, { attempt }) => {
      attempts.push(attempt);

      return Promise.reject(new PushFailed("refused", false));
    });

    await bull.enqueue(job);
    await until(async () => (await bull.deadLetters()).length === 1);
    await new Promise((done) => setTimeout(done, 200));

    expect(attempts).toEqual([1]);
  });
});
