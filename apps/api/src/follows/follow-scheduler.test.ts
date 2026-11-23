import { Redis } from "ioredis";
import { afterEach, describe, expect, it } from "vitest";

import { createTestRedis, type TestRedis } from "../../test/test-redis";
import { BullFollowScheduler } from "./follow-scheduler";

let redis: TestRedis | undefined;
const schedulers: BullFollowScheduler[] = [];

afterEach(async () => {
  await Promise.all(schedulers.splice(0).map((scheduler) => scheduler.onApplicationShutdown()));
  await redis?.clear();
  redis = undefined;
});

function start(tickSeconds: number, onTick: () => void = () => undefined) {
  redis ??= createTestRedis();

  const scheduler = new BullFollowScheduler(
    { redisUrl: redis.url, worker: true, tickSeconds, prefix: redis.prefix },
    {
      runDue: () => {
        onTick();

        return Promise.resolve(0);
      },
      pollTarget: () => Promise.resolve(),
    }
  );

  schedulers.push(scheduler);

  return scheduler;
}

async function keysOf(pattern: string) {
  const connection = new Redis(redis?.url ?? "");

  try {
    return await connection.keys(`${redis?.prefix}:${pattern}`);
  } finally {
    connection.disconnect();
  }
}

describe("BullFollowScheduler tick", () => {
  it("leaves one schedule however many times the API starts", async () => {
    for (let n = 0; n < 5; n++) {
      // oxlint-disable-next-line no-await-in-loop
      await start(3600).onApplicationBootstrap();
    }

    const repeat = await keysOf("follows:repeat");

    expect(repeat).toHaveLength(1);
  });

  it("does not keep a finished tick, so a day of ticks is not a day of keys", async () => {
    const ticks = { count: 0 };

    await start(0.05, () => ticks.count++).onApplicationBootstrap();

    const deadline = Date.now() + 8000;

    while (ticks.count < 6 && Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((done) => setTimeout(done, 25));
    }

    expect(ticks.count).toBeGreaterThanOrEqual(6);

    // The next tick waiting and at most the one being read; a leak holds one key per tick that ran.
    let held = await keysOf("follows:repeat:tick:*");

    for (let wait = 0; held.length > 2 && wait < 40; wait++) {
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((done) => setTimeout(done, 25));
      // oxlint-disable-next-line no-await-in-loop
      held = await keysOf("follows:repeat:tick:*");
    }

    expect(held.length).toBeLessThanOrEqual(2);
    expect(await keysOf("follows:completed")).toEqual([]);
  });
});
