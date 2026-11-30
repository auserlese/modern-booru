import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { MemoryCacheStore, UpstreamCache } from "./cache";
import { SourceError } from "./errors";

const schema = z.object({ n: z.number() });

/** A cache and the clock both it and its store read, in milliseconds. */
function clocked(options: { staleSeconds?: number; negativeSeconds?: number } = {}) {
  const clock = { now: 0 };
  const store = new MemoryCacheStore(() => clock.now);
  const cache = new UpstreamCache(store, { ...options, now: () => clock.now });

  return { clock, store, cache };
}

const missing = () => Promise.reject(new SourceError("not_found", "gone"));
const unavailable = () => new SourceError("upstream_unavailable", "down");

describe("UpstreamCache", () => {
  it("answers a repeat from the cache without calling upstream again", async () => {
    const cache = new UpstreamCache(new MemoryCacheStore());
    const load = vi.fn(() => Promise.resolve({ n: 1 }));

    await cache.remember("k", 60, schema, load);
    const second = await cache.remember("k", 60, schema, load);

    expect(second).toEqual({ n: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("calls upstream again once the TTL and the stale window have passed", async () => {
    const { clock, cache } = clocked({ staleSeconds: 30 });
    const load = vi.fn(() => Promise.resolve({ n: 1 }));

    await cache.remember("k", 60, schema, load);
    clock.now = 91_000;
    await cache.remember("k", 60, schema, load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ignores a cached value that no longer matches the schema", async () => {
    const store = new MemoryCacheStore();
    await store.set("k", JSON.stringify({ fresh: Date.now() + 60_000, data: { n: "old shape" } }), 60);
    const load = vi.fn(() => Promise.resolve({ n: 2 }));

    await expect(new UpstreamCache(store).remember("k", 60, schema, load)).resolves.toEqual({ n: 2 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("goes upstream when the store is down instead of failing the request", async () => {
    const broken = {
      get: () => Promise.reject(new Error("down")),
      set: () => Promise.reject(new Error("down")),
      delete: () => Promise.reject(new Error("down")),
    };
    const load = vi.fn(() => Promise.resolve({ n: 3 }));

    await expect(new UpstreamCache(broken).remember("k", 60, schema, load)).resolves.toEqual({ n: 3 });
  });

  describe("single flight", () => {
    it("shares one upstream call between concurrent misses on a key", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());
      const load = vi.fn(() => new Promise<{ n: number }>((done) => setTimeout(() => done({ n: 7 }), 20)));
      const calls = Array.from({ length: 20 }, () => cache.remember("k", 60, schema, load));


      expect(await Promise.all(calls)).toEqual(Array.from({ length: 20 }, () => ({ n: 7 })));
      expect(load).toHaveBeenCalledTimes(1);
    });

    it("does not share between different keys", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());
      const load = vi.fn(() => Promise.resolve({ n: 1 }));

      await Promise.all([cache.remember("a", 60, schema, load), cache.remember("b", 60, schema, load)]);

      expect(load).toHaveBeenCalledTimes(2);
    });

    it("hands every waiter the failure and lets the next call try again", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());
      const load = vi
        .fn<() => Promise<{ n: number }>>()
        .mockRejectedValueOnce(unavailable())
        .mockResolvedValue({ n: 1 });
      const waiters = [cache.remember("k", 60, schema, load), cache.remember("k", 60, schema, load)];

      await expect(Promise.all(waiters)).rejects.toMatchObject({ code: "upstream_unavailable" });
      expect(load).toHaveBeenCalledTimes(1);
      await expect(cache.remember("k", 60, schema, load)).resolves.toEqual({ n: 1 });
    });
  });

  describe("stale while revalidate", () => {
    it("serves a past-TTL entry at once and refreshes it behind the reader", async () => {
      const { clock, cache } = clocked({ staleSeconds: 600 });
      const load = vi.fn<() => Promise<{ n: number }>>().mockResolvedValueOnce({ n: 1 }).mockResolvedValue({ n: 2 });

      await cache.remember("k", 60, schema, load);
      clock.now = 61_000;

      expect(await cache.remember("k", 60, schema, load)).toEqual({ n: 1 });
      await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
      expect(await cache.remember("k", 60, schema, load)).toEqual({ n: 2 });
      expect(load).toHaveBeenCalledTimes(2);
    });

    it("starts one refresh however many readers hit the stale entry", async () => {
      const { clock, cache } = clocked();
      const load = vi.fn<() => Promise<{ n: number }>>().mockResolvedValueOnce({ n: 1 }).mockResolvedValue({ n: 2 });

      await cache.remember("k", 60, schema, load);
      clock.now = 61_000;
      await Promise.all(Array.from({ length: 10 }, () => cache.remember("k", 60, schema, load)));
      await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));

      expect(load).toHaveBeenCalledTimes(2);
    });

    it("keeps serving the stale entry while the Source fails", async () => {
      const { clock, cache } = clocked();
      const load = vi.fn<() => Promise<{ n: number }>>().mockResolvedValueOnce({ n: 1 }).mockRejectedValue(unavailable());

      await cache.remember("k", 60, schema, load);
      clock.now = 61_000;

      expect(await cache.remember("k", 60, schema, load)).toEqual({ n: 1 });
      await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
      expect(await cache.remember("k", 60, schema, load)).toEqual({ n: 1 });
    });

    it("fails once the stale window has also passed and the Source is still down", async () => {
      const { clock, cache } = clocked({ staleSeconds: 60 });
      const load = vi.fn<() => Promise<{ n: number }>>().mockResolvedValueOnce({ n: 1 }).mockRejectedValue(unavailable());

      await cache.remember("k", 60, schema, load);
      clock.now = 121_000;

      await expect(cache.remember("k", 60, schema, load)).rejects.toMatchObject({ code: "upstream_unavailable" });
    });

    it("serves nothing stale when the window is 0", async () => {
      const { clock, cache } = clocked({ staleSeconds: 0 });
      const load = vi.fn(() => Promise.resolve({ n: 1 }));

      await cache.remember("k", 60, schema, load);
      clock.now = 61_000;
      await cache.remember("k", 60, schema, load);

      expect(load).toHaveBeenCalledTimes(2);
    });
  });

  describe("failures and misses", () => {
    it("never stores an upstream failure as an answer", async () => {
      const { cache } = clocked();
      const load = vi
        .fn<() => Promise<{ n: number }>>()
        .mockRejectedValueOnce(new SourceError("upstream_rate_limited", "slow down", { retryAfterSeconds: 3 }))
        .mockResolvedValue({ n: 1 });

      await expect(cache.remember("k", 60, schema, load)).rejects.toMatchObject({ code: "upstream_rate_limited" });
      await expect(cache.remember("k", 60, schema, load)).resolves.toEqual({ n: 1 });
    });

    it("remembers a not_found briefly, as the same error", async () => {
      const { clock, cache } = clocked({ negativeSeconds: 30 });
      const load = vi
        .fn<() => Promise<{ n: number }>>()
        .mockRejectedValueOnce(new SourceError("not_found", "No such post."))
        .mockResolvedValue({ n: 1 });

      await expect(cache.remember("k", 300, schema, load)).rejects.toMatchObject({ code: "not_found", message: "No such post." });
      await expect(cache.remember("k", 300, schema, load)).rejects.toMatchObject({ code: "not_found" });
      expect(load).toHaveBeenCalledTimes(1);

      clock.now = 31_000;
      await expect(cache.remember("k", 300, schema, load)).resolves.toEqual({ n: 1 });
    });

    it("does not remember a not_found when negative caching is off", async () => {
      const { cache } = clocked({ negativeSeconds: 0 });
      const load = vi
        .fn<() => Promise<{ n: number }>>()
        .mockRejectedValueOnce(new SourceError("not_found", "gone"))
        .mockResolvedValue({ n: 1 });

      await expect(cache.remember("k", 60, schema, load)).rejects.toMatchObject({ code: "not_found" });
      await expect(cache.remember("k", 60, schema, load)).resolves.toEqual({ n: 1 });
    });

    it("forgets an entry a write made untrue", async () => {
      const { cache } = clocked();
      const load = vi.fn<() => Promise<{ n: number }>>().mockResolvedValueOnce({ n: 1 }).mockResolvedValue({ n: 2 });

      await cache.remember("k", 60, schema, load);
      await cache.forget("k");

      await expect(cache.remember("k", 60, schema, load)).resolves.toEqual({ n: 2 });
    });
  });
});

describe("UpstreamCache state", () => {
  it("peeks at what was put without calling anything, and says null for what is absent", async () => {
    const cache = new UpstreamCache(new MemoryCacheStore());

    expect(await cache.peek("state", schema)).toBeNull();

    await cache.put("state", 60, { n: 3 });

    expect(await cache.peek("state", schema)).toEqual({ n: 3 });
  });

  it("keeps state for its own TTL only, and ignores a stored shape it does not recognize", async () => {
    const { clock, cache } = clocked();

    await cache.put("state", 10, { n: 3 });
    expect(await cache.peek("state", z.object({ other: z.string() }))).toBeNull();

    clock.now += 11_000;

    expect(await cache.peek("state", schema)).toBeNull();
  });

  describe("with a failure key", () => {
    const anon = { failureKey: "failure:k:anon" };
    const keyed = { failureKey: "failure:k:keyed" };

    it("shares the data between readers with different failure keys", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());
      const load = vi.fn(() => Promise.resolve({ n: 1 }));

      await cache.remember("k", 60, schema, load, anon);
      await cache.remember("k", 60, schema, load, keyed);

      expect(load).toHaveBeenCalledTimes(1);
    });

    it("does not serve an anonymous 'not found' to a keyed reader", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());

      await expect(cache.remember("k", 60, schema, missing, anon)).rejects.toMatchObject({ code: "not_found" });
      await expect(cache.remember("k", 60, schema, missing, anon)).rejects.toMatchObject({ code: "not_found" });

      const load = vi.fn(() => Promise.resolve({ n: 2 }));

      await expect(cache.remember("k", 60, schema, load, keyed)).resolves.toEqual({ n: 2 });
      expect(load).toHaveBeenCalledTimes(1);
    });

    it("does not hand an in-flight anonymous failure to a keyed reader", async () => {
      const cache = new UpstreamCache(new MemoryCacheStore());
      const denied = cache.remember("k", 60, schema, () => Promise.reject(new SourceError("credentials_required", "401")), anon);
      const served = cache.remember("k", 60, schema, () => Promise.resolve({ n: 3 }), keyed);

      await expect(denied).rejects.toMatchObject({ code: "credentials_required" });
      await expect(served).resolves.toEqual({ n: 3 });
    });
  });
});
