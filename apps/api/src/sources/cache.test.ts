import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { MemoryCacheStore, UpstreamCache } from "./cache";

const schema = z.object({ n: z.number() });

describe("UpstreamCache", () => {
  it("answers a repeat from the cache without calling upstream again", async () => {
    const cache = new UpstreamCache(new MemoryCacheStore());
    const load = vi.fn(() => Promise.resolve({ n: 1 }));

    await cache.remember("k", 60, schema, load);
    const second = await cache.remember("k", 60, schema, load);

    expect(second).toEqual({ n: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("calls upstream again once the TTL has passed", async () => {
    let now = 0;
    const cache = new UpstreamCache(new MemoryCacheStore(() => now));
    const load = vi.fn(() => Promise.resolve({ n: 1 }));

    await cache.remember("k", 60, schema, load);
    now = 61_000;
    await cache.remember("k", 60, schema, load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ignores a cached value that no longer matches the schema", async () => {
    const store = new MemoryCacheStore();
    await store.set("k", JSON.stringify({ n: "old shape" }), 60);
    const load = vi.fn(() => Promise.resolve({ n: 2 }));

    await expect(new UpstreamCache(store).remember("k", 60, schema, load)).resolves.toEqual({
      n: 2,
    });
  });

  it("goes upstream when the store is down instead of failing the request", async () => {
    const broken = {
      get: () => Promise.reject(new Error("down")),
      set: () => Promise.reject(new Error("down")),
    };
    const load = vi.fn(() => Promise.resolve({ n: 3 }));

    await expect(new UpstreamCache(broken).remember("k", 60, schema, load)).resolves.toEqual({
      n: 3,
    });
  });
});
