import "reflect-metadata";

import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import {
  postPageSchema,
  postSchema,
  sourceListSchema,
  tagListSchema,
  tagSchema,
} from "@nocturne/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { testEnv } from "../../test/test-env";
import { AppModule } from "../app.module";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { configureApp } from "../configure-app";
import { PG_POOL } from "../db/tokens";
import { REDIS } from "../redis/tokens";
import { MemoryCacheStore, UpstreamCache } from "./cache";
import { MemoryBucketStore } from "./limits/bucket-store";
import { RateLimiter } from "./limits/rate-limiter";
import { RATE_LIMITER, UPSTREAM_CACHE } from "./tokens";

let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;

beforeAll(async () => {
  upstream = await startFakeDanbooru();
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

afterEach(async () => {
  await app?.close();
});

async function createApp(overrides: Partial<Env> = {}) {
  const env = testEnv({ DANBOORU_BASE_URL: upstream.url, ...overrides });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENV)
    .useValue(env)
    .overrideProvider(PG_POOL)
    .useValue({ query: () => Promise.resolve(), end: () => Promise.resolve() })
    .overrideProvider(REDIS)
    .useValue({ ping: () => Promise.resolve("PONG"), disconnect: () => undefined })
    .overrideProvider(UPSTREAM_CACHE)
    .useValue(new UpstreamCache(new MemoryCacheStore()))
    .overrideProvider(RATE_LIMITER)
    .useValue(
      new RateLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      })
    )
    .compile();

  app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return app;
}

describe("GET /sources", () => {
  it("lists Danbooru as read only", async () => {
    const response = await (await createApp()).inject({ method: "GET", url: "/sources" });
    const body = sourceListSchema.parse(response.json());

    expect(body.items).toEqual([
      expect.objectContaining({ id: "danbooru", name: "Danbooru", capabilities: [] }),
    ]);
  });
});

describe("GET /posts", () => {
  it("returns a Page of Posts with an opaque cursor and only signed imagor URLs", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?source=danbooru&q=scenery&limit=4" });
    const page = postPageSchema.parse(response.json());

    expect(page.items).toHaveLength(4);
    expect(page.nextCursor).toEqual(expect.any(String));

    const urls = page.items.flatMap((post) =>
      [...post.renditions.thumb, ...post.renditions.display].map((r) => r.url)
    );

    expect(urls.length).toBeGreaterThan(0);

    for (const url of urls) {
      // The browser must only ever be handed our imagor path; never an upstream or CDN URL.
      expect(url).toMatch(/^\/img\/[A-Za-z0-9_-]{43}=\/fit-in\//);
    }
  });

  it("walks the pages with the cursor", async () => {
    const instance = await createApp();
    const first = postPageSchema.parse(
      (await instance.inject({ method: "GET", url: "/posts?q=scenery&limit=4" })).json()
    );
    const second = postPageSchema.parse(
      (
        await instance.inject({
          method: "GET",
          url: `/posts?q=scenery&limit=4&cursor=${first.nextCursor}`,
        })
      ).json()
    );

    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect(new Set([...first.items, ...second.items].map((post) => post.id)).size).toBe(8);
  });

  it("serves a repeat request from the cache, not upstream", async () => {
    const instance = await createApp();

    await instance.inject({ method: "GET", url: "/posts?q=scenery&limit=4" });
    await instance.inject({ method: "GET", url: "/posts?q=scenery&limit=4" });

    expect(upstream.requests.filter((request) => request.startsWith("/posts.json"))).toHaveLength(
      1
    );
  });

  it("enforces Safe mode, and stops enforcing it when the config says so", async () => {
    const safe = postPageSchema.parse(
      (await (await createApp()).inject({ method: "GET", url: "/posts?limit=100" })).json()
    );

    expect(safe.items.every((post) => post.rating === "g" || post.rating === "s")).toBe(true);

    await app?.close();
    const open = postPageSchema.parse(
      (
        await (
          await createApp({ SAFE_MODE_ENFORCED: false })
        ).inject({ method: "GET", url: "/posts?limit=100" })
      ).json()
    );

    expect(open.items.some((post) => post.rating === "e")).toBe(true);
  });

  it("maps upstream 429 to a typed 429 with Retry-After", async () => {
    const instance = await createApp();
    upstream.fail({ status: 429, headers: { "retry-after": "4" } });

    const response = await instance.inject({ method: "GET", url: "/posts?q=scenery" });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("4");
    expect(response.json()).toMatchObject({ code: "upstream_rate_limited", retryAfterSeconds: 4 });
  });

  it("maps upstream 5xx to a typed 502", async () => {
    const instance = await createApp();
    upstream.fail({ status: 503 });

    const response = await instance.inject({ method: "GET", url: "/posts?q=scenery" });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({ code: "upstream_unavailable" });
  });

  it("does not cache a failure", async () => {
    const instance = await createApp();
    upstream.fail({ status: 503 });

    await instance.inject({ method: "GET", url: "/posts?q=scenery" });
    const retry = await instance.inject({ method: "GET", url: "/posts?q=scenery" });

    expect(retry.statusCode).toBe(200);
  });

  it("explains the anonymous tag limit as a 422", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=scenery+moss+highres" });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "tag_limit_exceeded" });
  });

  it("rejects a bad cursor with a typed 400", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?cursor=garbage" });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid_cursor" });
  });
});

describe("GET /posts/:id", () => {
  it("returns one Post with Tag counts", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts/danbooru:12607104" });
    const post = postSchema.parse(response.json());

    expect(post.id).toBe("danbooru:12607104");
    expect(post.tags.find((tag) => tag.name === "scenery")?.postCount).toBe(76801);
  });

  it("answers 404 for a missing, malformed or Safe-mode-hidden post", async () => {
    const instance = await createApp();

    for (const id of ["danbooru:1", "nonsense", "danbooru:12607002"]) {
      const response = await instance.inject({ method: "GET", url: `/posts/${id}` });

      expect(response.statusCode, id).toBe(404);
      expect(response.json(), id).toMatchObject({ code: "not_found" });
    }
  });
});

describe("GET /tags", () => {
  it("returns tag info", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/tags/hatsune_miku?source=danbooru" });

    expect(tagSchema.parse(response.json())).toEqual({
      name: "hatsune_miku",
      category: "character",
      postCount: 149870,
    });
  });

  it("autocompletes", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/tags/autocomplete?q=scen&limit=3" });
    const tags = tagListSchema.parse(response.json());

    expect(tags.items.length).toBeGreaterThan(0);
    expect(tags.items[0]?.name).toBe("scenery");
  });

  it("answers 404 for an unknown tag", async () => {
    const response = await (await createApp()).inject({ method: "GET", url: "/tags/no_such_tag" });

    expect(response.statusCode).toBe(404);
  });
});

describe("GET /openapi.json", () => {
  it("documents the Source endpoints and their error bodies", async () => {
    const document = (
      await (await createApp()).inject({ method: "GET", url: "/openapi.json" })
    ).json<{
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
    }>();

    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        "/sources",
        "/posts",
        "/posts/{id}",
        "/tags/autocomplete",
        "/tags/{name}",
      ])
    );
    expect(Object.keys(document.paths["/posts"]?.get?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "429", "502", "504", "422", "400"])
    );
  });
});
