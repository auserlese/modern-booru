import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { MemoryCacheStore } from "./cache";

// One Redis, two upstreams: what one answered must never be served as the other's.
let first: FakeDanbooru;
let second: FakeDanbooru;
const apps: NestFastifyApplication[] = [];

beforeAll(async () => {
  first = await startFakeDanbooru({ cdnOrigin: "http://cdn-first.test" });
  second = await startFakeDanbooru({ cdnOrigin: "http://cdn-second.test" });
});

afterAll(async () => {
  await Promise.all([first.close(), second.close()]);
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function appOn(upstream: FakeDanbooru, store: MemoryCacheStore) {
  const { app } = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, GELBOORU_BASE_URL: "http://127.0.0.1:1", UPSTREAM_RATE_SCALE: 100 },
    { cacheStore: store }
  );

  apps.push(app);

  return app;
}

const ROUTES = [
  "/posts?source=danbooru&q=scenery&limit=4",
  "/posts/danbooru:12607104",
  "/posts/danbooru:12607104/notes",
  "/pools?source=danbooru",
  "/posts/danbooru:12607104/similar?limit=5",
];

describe("the upstream cache across upstreams", () => {
  it.each(ROUTES)("%s is asked of each upstream, not answered from the other's entry", async (url) => {
    const store = new MemoryCacheStore();
    const a = await appOn(first, store);
    const b = await appOn(second, store);

    first.reset();
    second.reset();
    expect((await a.inject({ method: "GET", url })).statusCode).toBe(200);
    expect(first.requests.length).toBeGreaterThan(0);
    expect(second.requests).toEqual([]);

    expect((await b.inject({ method: "GET", url })).statusCode).toBe(200);
    expect(second.requests.length).toBeGreaterThan(0);
  });

  it("still answers a repeat on the same upstream from the cache", async () => {
    const store = new MemoryCacheStore();
    const a = await appOn(first, store);
    const again = await appOn(first, store);

    first.reset();
    await a.inject({ method: "GET", url: "/posts?source=danbooru&q=scenery&limit=4" });
    const calls = first.requests.length;
    await again.inject({ method: "GET", url: "/posts?source=danbooru&q=scenery&limit=4" });

    expect(first.requests).toHaveLength(calls);
  });
});
