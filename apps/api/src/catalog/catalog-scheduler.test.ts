import { Redis } from "ioredis";
import { afterEach, describe, expect, it } from "vitest";

import { createTestRedis, type TestRedis } from "../../test/test-redis";
import type { SweepProgress } from "./catalog-refresher";
import { BullCatalogScheduler } from "./catalog-scheduler";

let redis: TestRedis | undefined;
const schedulers: BullCatalogScheduler[] = [];

afterEach(async () => {
  await Promise.all(schedulers.splice(0).map((scheduler) => scheduler.onApplicationShutdown()));
  await redis?.clear();
  redis = undefined;
  sweeps = [];
});

let sweeps: SweepProgress[] = [];

function start(calls: string[], worker = true) {
  redis ??= createTestRedis();

  const scheduler = new BullCatalogScheduler(
    { redisUrl: redis.url, worker, prefix: redis.prefix },
    {
      refreshAll: (options) =>
        Promise.resolve(void calls.push(options?.force ? "all-forced" : "all")),
      refreshEmpty: () => Promise.resolve(void calls.push("empty")),
      refresh: (source) => {
        calls.push(`sweep-${source}`);

        return Promise.resolve({ source, written: 0, removed: 0 });
      },
      inProgress: () => Promise.resolve(sweeps),
    }
  );

  schedulers.push(scheduler);

  return scheduler;
}

const until = async (done: () => boolean) => {
  const deadline = Date.now() + 8000;

  while (!done() && Date.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};

describe("BullCatalogScheduler", () => {
  it("fills empty catalogs at boot, and leaves one daily schedule however many processes start", async () => {
    const calls: string[] = [];

    for (let n = 0; n < 3; n++) {
      // oxlint-disable-next-line no-await-in-loop
      await start(calls).onApplicationBootstrap();
    }

    await until(() => calls.includes("empty"));
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(calls).toContain("empty");
    // The schedule's first run is due the moment it is registered, and only the first registration makes one.
    expect(calls.filter((call) => call === "all")).toHaveLength(1);

    const connection = new Redis(redis?.url ?? "");

    try {
      expect(await connection.keys(`${redis?.prefix}:catalog:repeat`)).toHaveLength(1);
    } finally {
      connection.disconnect();
    }
  });

  it("queues a nudge as one waiting job however often it is asked, and runs it as a full refresh", async () => {
    const calls: string[] = [];
    const scheduler = start(calls, false);

    await Promise.all([scheduler.nudge(), scheduler.nudge()]);

    const connection = new Redis(redis?.url ?? "");

    try {
      expect(await connection.llen(`${redis?.prefix}:catalog:wait`)).toBe(1);
    } finally {
      connection.disconnect();
    }

    await start(calls).onApplicationBootstrap();
    await until(() => calls.includes("all-forced") && calls.includes("all"));

    // One from the schedule's first run, one from the nudge, which also starts a paced sweep that is not due.
    expect(calls.filter((call) => call === "all")).toHaveLength(1);
    expect(calls.filter((call) => call === "all-forced")).toHaveLength(1);
  });

  it("arms the next burst of a sweep under way as one delayed job, and runs it when due", async () => {
    const calls: string[] = [];
    const soon = new Date(Date.now() + 300).toISOString();

    sweeps = [
      {
        source: "gelbooru",
        status: "waiting",
        pagesDone: 5,
        startedAt: soon,
        lastProgressAt: soon,
        resumeAt: soon,
      },
    ];

    for (let n = 0; n < 2; n++) {
      // oxlint-disable-next-line no-await-in-loop
      await start(calls).onApplicationBootstrap();
    }

    const connection = new Redis(redis?.url ?? "");

    try {
      const delayed = await connection.zrange(`${redis?.prefix}:catalog:delayed`, "0", "-1");

      expect(delayed.filter((id) => id.startsWith("sweep-"))).toHaveLength(1);
    } finally {
      connection.disconnect();
    }

    await until(() => calls.includes("sweep-gelbooru"));

    expect(calls.filter((call) => call === "sweep-gelbooru")).toHaveLength(1);
  });

  it("registers nothing without the worker flag", async () => {
    const calls: string[] = [];

    await start(calls, false).onApplicationBootstrap();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(calls).toEqual([]);
  });
});
