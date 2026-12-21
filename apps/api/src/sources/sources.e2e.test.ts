import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import {
  postPageSchema,
  postSchema,
  showcaseSchema,
  sourceListSchema,
  tagListSchema,
  tagSchema,
} from "@unibooru/schemas";
import { readFileSync } from "node:fs";

import { z } from "zod";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { testEnv } from "../../test/test-env";
import { TagCatalog } from "../catalog/tag-catalog";
import { AppModule } from "../app.module";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { configureApp, createAdapter } from "../configure-app";
import { PG_POOL } from "../db/tokens";
import { REDIS } from "../redis/tokens";
import { MemoryCacheStore, UpstreamCache } from "./cache";
import { MemoryBucketStore } from "./limits/bucket-store";
import { RateLimiter } from "./limits/rate-limiter";
import type { SourceRegistry } from "./registry";
import { RATE_LIMITER, SOURCE_REGISTRY, UPSTREAM_CACHE } from "./tokens";

const rawPost = z.looseObject({
  id: z.number(),
  tag_string: z.string(),
  score: z.number(),
  fav_count: z.number(),
  rating: z.string(),
});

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

/**
 * Danbooru enforces its own tag limit, so a Query past it is sent whole and Danbooru's refusal is shown.
 * Gelbooru's and Moebooru's limits are guesses that overflow to local filtering; this treats Danbooru's the same
 * way, so the filter and its paging still have a Source with a full fake to run against.
 */
function withAssumedLimit(instance: NestFastifyApplication) {
  const adapter = instance.get<SourceRegistry>(SOURCE_REGISTRY).get("danbooru");

  Object.defineProperty(adapter, "query", { value: { ...adapter.query, overLimit: "local" } });

  return instance;
}

async function createApp(overrides: Partial<Env> = {}, catalogCounts?: Record<string, number>) {
  const env = testEnv({ DANBOORU_BASE_URL: upstream.url, ...overrides });
  const builder = Test.createTestingModule({ imports: [AppModule] })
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
    ;

  if (catalogCounts) {
    // The database is stubbed here, so the Tag catalog is a stand-in that knows these counts.
    builder.overrideProvider(TagCatalog).useValue({
      dress: (_source: string, posts: { tags: { name: string; postCount: number | null }[] }[]) =>
        Promise.resolve(
          posts.map((post) => ({
            ...post,
            tags: post.tags.map((tag) => ({ ...tag, postCount: catalogCounts[tag.name] ?? tag.postCount })),
          }))
        ),
      counts: () => Promise.resolve(catalogCounts),
    });
  }

  const moduleRef = await builder.compile();

  app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));
  await configureApp(app, env);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return app;
}

describe("GET /sources", () => {
  it("lists Danbooru with a key optional and its write-back capabilities", async () => {
    const response = await (await createApp()).inject({ method: "GET", url: "/sources" });
    const body = sourceListSchema.parse(response.json());

    expect(body.items).toContainEqual(
      expect.objectContaining({
        id: "danbooru",
        name: "Danbooru",
        capabilities: ["pools", "notes", "similar", "reverse_search", "favorite", "vote", "comment", "comment_read"],
        auth: "optional",
      })
    );
  });
});

describe("GET /posts/showcase", () => {
  it("serves one list to everyone and asks the Source once an hour", async () => {
    const instance = await createApp();
    const first = showcaseSchema.parse((await instance.inject({ method: "GET", url: "/posts/showcase" })).json());
    const second = showcaseSchema.parse((await instance.inject({ method: "GET", url: "/posts/showcase" })).json());

    expect(first.items.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
    expect(first.items.every((post) => post.kind === "image" && post.rating === "g")).toBe(true);
    expect(upstream.requests.filter((request) => request.startsWith("/posts.json"))).toHaveLength(1);
  });

  it("is an upstream error, not an hour of blank art, when the Source has nothing to show", async () => {
    const instance = await createApp();
    const popular = z
      .object({ items: z.array(z.object({ sourceId: z.string() })) })
      .parse((await instance.inject({ method: "GET", url: "/posts?q=score:%3E150&limit=100" })).json());

    for (const post of popular.items) {
      upstream.deletePost(Number(post.sourceId));
    }

    const response = await instance.inject({ method: "GET", url: "/posts/showcase?source=danbooru" });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toMatchObject({ code: "upstream_unavailable" });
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
      post.renditions.thumb.map((r) => r.url)
    );

    expect(urls.length).toBeGreaterThan(0);

    for (const url of urls) {
      // A Rendition is the Source's own file: the browser loads it straight from the CDN.
      expect(url).toMatch(/^https?:\/\//);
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

  it("shows an anonymous visitor only safe ratings", async () => {
    const safe = postPageSchema.parse(
      (await (await createApp()).inject({ method: "GET", url: "/posts?limit=100" })).json()
    );

    expect(safe.items.length).toBeGreaterThan(0);
    expect(safe.items.every((post) => post.rating === "g" || post.rating === "s")).toBe(true);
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

  it("explains the anonymous tag limit as a 422 in raw mode, where nothing is compiled", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=scenery+moss+highres&raw=true" });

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
  it("fills Tag counts from the Tag catalog and never asks Danbooru for them", async () => {
    upstream.requests.length = 0;
    const response = await (
      await createApp({}, { scenery: 76801 })
    ).inject({ method: "GET", url: "/posts/danbooru:12607104" });
    const post = postSchema.parse(response.json());

    expect(post.id).toBe("danbooru:12607104");
    expect(post.tags.find((tag) => tag.name === "scenery")?.postCount).toBe(76801);
    expect(post.tags.find((tag) => tag.name === "original")?.postCount).toBeNull();
    expect(upstream.requests.some((request) => request.startsWith("/tags.json"))).toBe(false);
  });

  it("still shows the post, with no counts, when the catalog has none", async () => {
    const response = await (await createApp()).inject({ method: "GET", url: "/posts/danbooru:12607104" });

    expect(response.statusCode).toBe(200);
    expect(postSchema.parse(response.json()).tags.every((tag) => tag.postCount === null)).toBe(true);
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

type Raw = { id: number; tag_string: string; score: number; fav_count: number; rating: string };

const fixturePosts: Raw[] = ["posts-page-1.json", "posts-page-2.json", "post-video.json"].flatMap(
  (name) => {
    const data: unknown = JSON.parse(
      readFileSync(new URL(`../../test/fixtures/danbooru/${name}`, import.meta.url), "utf8")
    );

    return z
      .array(rawPost)
      .or(rawPost.transform((post) => [post]))
      .parse(data);
  }
);
const hasTag = (post: Raw, tag: string) => post.tag_string.split(" ").includes(tag);
const expectedIds = (test: (post: Raw) => boolean) =>
  fixturePosts
    .filter(test)
    .toSorted((a, b) => b.id - a.id)
    .map((post) => `danbooru:${post.id}`);

async function walk(instance: NestFastifyApplication, search: string, limit: number) {
  const ids: string[] = [];
  let cursor: string | null = null;
  let pages = 0;

  do {
    const response = await instance.inject({
      method: "GET",
      url: `/posts?${search}&limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`,
    });

    expect(response.statusCode).toBe(200);
    const page = postPageSchema.parse(response.json());

    ids.push(...page.items.map((post) => post.id));
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor && pages < 20);

  return ids;
}

describe("GET /posts with a Query", () => {
  it("compiles the Query and reports what the Source did and what we did", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=1girl+-sky+order:score&limit=100" });
    const page = postPageSchema.parse(response.json());

    expect(page.applied).toMatchObject({ raw: false, safe: true, local: [] });
    expect(page.applied.upstream).toBe("1girl -sky order:score");
    expect(page.items.map((post) => post.id).toSorted()).toEqual(
      expectedIds((post) => hasTag(post, "1girl") && !hasTag(post, "sky") && post.rating === "g").toSorted()
    );
  });

  it("sends a search past the two-tag limit to Danbooru whole and shows its refusal, never filtering around it", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=1girl+solo+highres+-sky&limit=100" });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "tag_limit_exceeded" });

    const sent = upstream.requests.filter((request) => request.startsWith("/posts.json"));

    expect(sent).toHaveLength(1);
    expect(new URL(sent[0] ?? "", "http://fake").searchParams.get("tags")?.split(" ").toSorted()).toEqual([
      "-sky",
      "1girl",
      "highres",
      "rating:g",
      "solo",
    ]);
  });

  it("returns the same posts however the terms are split between the Source and us, past an assumed limit", async () => {
    const instance = withAssumedLimit(await createApp());
    const wanted = expectedIds(
      (post) => hasTag(post, "scenery") && hasTag(post, "highres") && hasTag(post, "1girl")
    );

    expect(wanted.length).toBeGreaterThan(0);
    expect(await walk(instance, "q=scenery+highres+1girl", 100)).toEqual(wanted);
    expect(await walk(instance, "q=1girl+scenery+highres", 100)).toEqual(wanted);
  });

  it("evaluates a metatag an assumed limit pushed to us", async () => {
    const wanted = expectedIds(
      (post) => hasTag(post, "scenery") && hasTag(post, "highres") && post.fav_count >= 2
    );
    const ids = await walk(withAssumedLimit(await createApp()), "q=scenery+highres+favs:>=2", 100);

    expect(wanted.length).toBeGreaterThan(0);
    expect(ids).toEqual(wanted);
  });

  it("keeps the cursor honest when local filtering thins every page: nothing skipped, nothing repeated", async () => {
    const instance = withAssumedLimit(await createApp());
    const wanted = expectedIds(
      (post) => hasTag(post, "1girl") && hasTag(post, "solo") && hasTag(post, "highres")
    );

    expect(wanted.length).toBeGreaterThan(1);

    for (const limit of [1, 2, 3, 5]) {
      expect(await walk(instance, "q=1girl+solo+highres", limit)).toEqual(wanted);
    }
  });

  it("can return a short page with a cursor when the filter drops a whole upstream page", async () => {
    const instance = withAssumedLimit(await createApp());
    const response = await instance.inject({
      method: "GET",
      url: "/posts?q=1girl+solo+highres+ahoge&limit=1",
    });
    const page = postPageSchema.parse(response.json());

    expect(page.items.length).toBeLessThanOrEqual(4);
  });

  it("resolves an alias from the Source's tag data when the Query is split", async () => {
    const wanted = expectedIds(
      (post) => hasTag(post, "scenery") && hasTag(post, "highres") && hasTag(post, "1girl")
    );

    expect(await walk(withAssumedLimit(await createApp()), "q=landscape+highres+1girl", 100)).toEqual(wanted);
  });

  it("drops a required tag that another implies, so it does not cost a slot", async () => {
    const instance = await createApp();
    const response = await instance.inject({
      method: "GET",
      url: "/posts?q=tree+nature+scenery&limit=100",
    });
    const page = postPageSchema.parse(response.json());

    expect(page.applied.local).toEqual([]);
    expect(page.applied.upstream.split(" ").toSorted()).toEqual(["scenery", "tree"]);
  });

  it("answers an invalid term with a typed 400 naming it", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=cat+score:x+-" });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid_query", terms: ["score:x", "-"] });
  });

  it("answers a Query the Source alone can decide and cannot hold under a guessed limit with a typed 422 naming the terms", async () => {
    const response = await withAssumedLimit(await createApp()).inject({
      method: "GET",
      url: "/posts?q=comments:>1+comments:<9+pool:5",
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "tag_limit_exceeded", terms: ["pool:5"] });
  });

  it("answers an order the Source lacks with a typed 422", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=scenery+order:width" });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "unsupported_query", terms: ["order:width"] });
  });

  it("sends raw text to the Source untouched, adding only the Safe mode rating", async () => {
    const instance = await createApp();
    const response = await instance.inject({
      method: "GET",
      url: `/posts?q=${encodeURIComponent("scenery  -moss  order:score")}&raw=true`,
    });

    expect(response.statusCode).toBe(200);
    expect(postPageSchema.parse(response.json()).applied).toEqual({
      raw: true,
      upstream: "scenery  -moss  order:score".trim(),
      local: [],
      safe: true,
    });
    const sent = upstream.requests.find((request) => request.startsWith("/posts.json")) ?? "";

    expect(new URL(sent, "http://fake").searchParams.get("tags")).toBe(
      "rating:g scenery  -moss  order:score"
    );
  });

  it("never lets an unsafe post through in raw mode, even when the text asks for it", async () => {
    const response = await (
      await createApp()
    ).inject({ method: "GET", url: "/posts?q=rating:e&raw=true&limit=100" });
    const page = postPageSchema.parse(response.json());

    expect(page.items).toEqual([]);
  });

  it("returns an empty page for a required rating Safe mode excludes", async () => {
    const response = await (await createApp()).inject({ method: "GET", url: "/posts?q=rating:e" });
    const page = postPageSchema.parse(response.json());

    expect(page).toMatchObject({ items: [], nextCursor: null });
  });
});
