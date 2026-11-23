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
