import { describe, expect, it } from "vitest";

import { MemoryBucketStore } from "./limits/bucket-store";
import type { Clock } from "./limits/clock";
import { RateLimiter } from "./limits/rate-limiter";
import { UpstreamClient } from "./upstream-client";

function fakeClock(): Clock & { elapsedMs(): number } {
  let now = 1_000_000;
  const start = now;

  return {
    now: () => now,
    sleep: (ms) => {
      now += ms;
      return Promise.resolve();
    },
    elapsedMs: () => now - start,
  };
}

function clientWith(ceiling?: { capacity: number; refillPerSecond: number }) {
  const clock = fakeClock();
  const sent: string[] = [];
  const client = new UpstreamClient({
    source: "danbooru",
    baseUrl: "https://upstream.test",
    userAgent: "test",
    bucket: { capacity: 3, refillPerSecond: 1 },
    ...(ceiling ? { ceiling } : {}),
    limiter: new RateLimiter(new MemoryBucketStore(), clock),
    fetch: (input) => {
      sent.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      return Promise.resolve(new Response("[]"));
    },
  });

  return { client, clock, sent };
}

const as = (scope: string) => ({ auth: { scope } });

describe("UpstreamClient global ceiling", () => {
  it("lets each Credential's own bucket carry its reader when there is no ceiling", async () => {
    const { client, clock } = clientWith();

    for (const scope of ["k1", "k2", "k3", "k4"]) {
      for (let i = 0; i < 3; i++) {
        await client.getJson("/posts.json", {}, as(scope));
      }
    }

    expect(clock.elapsedMs()).toBe(0);
  });

  it("holds every reader together to the ceiling, whichever Credential they bring", async () => {
    const { client, clock, sent } = clientWith({ capacity: 6, refillPerSecond: 2 });

    for (const scope of ["k1", "k2", "k3", "k4"]) {
      for (let i = 0; i < 3; i++) {
        await client.getJson("/posts.json", {}, as(scope));
      }
    }

    // Twelve requests, each inside its own bucket: 6 in the ceiling's burst, the other 6 at 2 per second.
    expect(sent).toHaveLength(12);
    expect(clock.elapsedMs()).toBe(3000);
  });

  it("counts anonymous requests against the same ceiling", async () => {
    const { client, clock } = clientWith({ capacity: 3, refillPerSecond: 1 });

    for (let i = 0; i < 3; i++) {
      await client.getJson("/posts.json", {});
    }

    await client.getJson("/posts.json", {}, as("k1"));

    expect(clock.elapsedMs()).toBe(1000);
  });
});

describe("UpstreamClient buckets", () => {
  it("keeps a separate budget per upstream host under one shared store", async () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(new MemoryBucketStore(), clock);
    const on = (baseUrl: string) =>
      new UpstreamClient({
        source: "danbooru",
        baseUrl,
        userAgent: "test",
        bucket: { capacity: 3, refillPerSecond: 1 },
        limiter,
        fetch: () => Promise.resolve(new Response("[]")),
      });
    const real = on("https://danbooru.donmai.us");
    const fake = on("http://127.0.0.1:8897");

    for (let i = 0; i < 3; i++) {
      await real.getJson("/posts.json", {});
    }

    const before = clock.elapsedMs();

    for (let i = 0; i < 3; i++) {
      await fake.getJson("/posts.json", {});
    }

    expect(clock.elapsedMs()).toBe(before);
  });
});

function slowedClient() {
  const clock = { now: 1_000_000 };
  let status = 429;
  const sent: number[] = [];
  const client = new UpstreamClient({
    source: "danbooru",
    baseUrl: "https://upstream.test",
    userAgent: "test",
    bucket: { capacity: 100, refillPerSecond: 100 },
    limiter: new RateLimiter(new MemoryBucketStore(), fakeClock()),
    now: () => clock.now,
    fetch: () => {
      sent.push(clock.now);
      return Promise.resolve(
        status === 429 ? new Response("", { status, headers: { "retry-after": "30" } }) : new Response("[]")
      );
    },
  });

  return { client, clock, sent, recover: () => (status = 200) };
}

describe("UpstreamClient slow down", () => {
  it("sends nothing to a Source for the time it asked after a 429", async () => {
    const { client, clock, sent, recover } = slowedClient();

    await expect(client.getJson("/posts.json", {})).rejects.toMatchObject({ code: "upstream_rate_limited", retryAfterSeconds: 30 });
    clock.now += 10_000;
    await expect(client.getJson("/posts.json", {})).rejects.toMatchObject({ code: "upstream_rate_limited", retryAfterSeconds: 20 });
    expect(sent).toHaveLength(1);

    recover();
    clock.now += 20_000;
    await expect(client.getJson("/posts.json", {})).resolves.toEqual([]);
    expect(sent).toHaveLength(2);
  });

  it("keeps a reader's own Credential apart from the shared budget it was not told about", async () => {
    const { client, sent } = slowedClient();

    await expect(client.getJson("/posts.json", {})).rejects.toThrow();
    await expect(client.getJson("/posts.json", {}, as("k1"))).rejects.toThrow();
    expect(sent).toHaveLength(2);
  });
});
