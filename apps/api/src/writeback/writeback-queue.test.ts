import { randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { PushFailed, type WritebackJob } from "./jobs";
import { BullWritebackQueue } from "./writeback-queue";
import type { WritebackRunner } from "./writeback-runner";

const REDIS = process.env.TEST_REDIS_URL ?? "redis://localhost:6380";
const job: WritebackJob = { accountId: "a", postId: "danbooru:1", kind: "favorite", credentialSession: null };

let queue: BullWritebackQueue | undefined;

afterEach(async () => {
  await queue?.onApplicationShutdown();
  queue = undefined;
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
  queue = new BullWritebackQueue(
    { redisUrl: REDIS, worker: true, maxAttempts, backoffMs: 20, prefix: `test-${randomBytes(4).toString("hex")}` },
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
