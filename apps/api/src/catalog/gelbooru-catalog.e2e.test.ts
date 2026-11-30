import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postPageSchema, postSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { ANONYMOUS } from "../auth/viewer";
import type { Database } from "../db/db.module";
import { DB } from "../db/tokens";
import { MetricsService } from "../platform/metrics/metrics.service";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { SourcesService } from "../sources/sources.service";
import { CatalogRefresher } from "./catalog-refresher";

const SERVER_KEY = { user: "42", secret: "server-key-for-tests" };

let database: TestDatabase;
let upstream: FakeBooru;
let app: NestFastifyApplication;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeBooru("gelbooru", { key: SERVER_KEY });
  app = (
    await createTestApp(
      {
        GELBOORU_BASE_URL: upstream.url,
        GELBOORU_USER_ID: SERVER_KEY.user,
        GELBOORU_API_KEY: SERVER_KEY.secret,
        UPSTREAM_RATE_SCALE: 100,
      },
      { databaseUrl: database.url }
    )
  ).app;
});

afterAll(async () => {
  await app.close();
  await upstream.close();
  await database.drop();
});

beforeEach(async () => {
  upstream.reset();
  await sql(z.unknown(), "delete from tags");
  await sql(z.unknown(), "delete from catalog_sweeps");
});

async function sql<T extends z.ZodType>(schema: T, text: string, params: unknown[] = []): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

const stored = () =>
  sql(
    z.object({ name: z.string(), category: z.string(), post_count: z.number(), source_category: z.string().nullable() }),
    "select name, category, post_count, source_category from tags where source = 'gelbooru' order by name"
  );
const refresher = () => app.get(CatalogRefresher);
/** A refresher that knows only Gelbooru, so "every Source" never reaches the other sites' real hosts. */
const gelbooruOnly = (instance: NestFastifyApplication) => {
  const registry = instance.get<SourceRegistry>(SOURCE_REGISTRY);

  return new CatalogRefresher(
    instance.get<Database>(DB),
    { ...registry, all: () => [registry.get("gelbooru")] },
    instance.get(MetricsService)
  );
};
const tagRequests = () => upstream.requests.filter((path) => new URL(path, "http://x").searchParams.get("s") === "tag");
const lookups = () => tagRequests().filter((path) => !new URL(path, "http://x").searchParams.has("after_id"));
const count = async (result: "ok" | "failed" | "skipped") =>
  Number(
    new RegExp(`catalog_refresh_total\\{source="gelbooru",result="${result}"\\} (\\d+)`).exec(
      await app.get(MetricsService).render()
    )?.[1] ?? 0
  );

describe("Gelbooru catalog refresh", () => {
  it("sweeps by after_id to the empty page and stores the tags that have Posts", async () => {
    await refresher().refresh("gelbooru");

    // 246 tags in pages of 100, then the empty page.
    expect(tagRequests()).toHaveLength(4);

    const tags = await stored();

    expect(tags.every((tag) => tag.post_count > 0)).toBe(true);
    expect(tags.some((tag) => tag.name === "unused_tag")).toBe(false);
    expect(tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist", source_category: "1" });
    expect(tags.find((tag) => tag.name === "deprecated_six")).toMatchObject({ category: "general", source_category: "6" });
    expect(tags).toHaveLength(244);
  });

  it("is filled at boot when empty and left alone when it already has tags", async () => {
    await gelbooruOnly(app).refreshEmpty();
    expect(tagRequests()).toHaveLength(4);

    await gelbooruOnly(app).refreshEmpty();
    expect(tagRequests()).toHaveLength(4);
  });

  it("keeps the old catalog when the sweep fails part way", async () => {
    await refresher().refresh("gelbooru");
    await sql(z.unknown(), "insert into tags (source, name, category, post_count) values ('gelbooru', 'kept_tag', 'general', 3)");

    const before = (await stored()).length;
    const failed = await count("failed");

    upstream.fail({ status: 500 });
    await expect(refresher().refresh("gelbooru")).rejects.toMatchObject({ code: "upstream_unavailable" });

    expect(await stored()).toHaveLength(before);
    expect((await count("failed")) - failed).toBe(1);
  });

  it("keeps the old catalog when the key is refused, counting a skip and not a failure", async () => {
    await refresher().refresh("gelbooru");

    const before = (await stored()).length;
    const failed = await count("failed");
    const skipped = await count("skipped");

    upstream.fail({ status: 401 });
    await expect(refresher().refresh("gelbooru")).resolves.toMatchObject({ written: 0 });

    expect(await stored()).toHaveLength(before);
    expect(await count("failed")).toBe(failed);
    expect((await count("skipped")) - skipped).toBe(1);
  });

  it("dresses feed chips and asks the Source for no tag once the catalog is filled", async () => {
    const feed = async () =>
      postPageSchema
        .parse((await app.inject({ method: "GET", url: "/posts?source=gelbooru&q=scenery&limit=4" })).json())
        .tagCounts;

    const bare = await feed();

    expect(bare.every((tag) => tag.category === "general")).toBe(true);

    await refresher().refresh("gelbooru");
    upstream.reset();

    const dressed = await feed();

    expect(dressed.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist" });
    expect(dressed.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character" });
    expect(tagRequests()).toEqual([]);

    const detail = await app.inject({ method: "GET", url: "/posts/gelbooru:5000" });

    expect(detail.statusCode).toBe(200);
    expect(postSchema.parse(detail.json()).tags.find((tag) => tag.name === "series_x")).toMatchObject({
      category: "copyright",
    });
    expect(tagRequests()).toEqual([]);
  });

  it("falls back to a per-name lookup for a post's tags while the catalog is empty", async () => {
    const detail = await app.inject({ method: "GET", url: "/posts/gelbooru:4998" });

    expect(detail.statusCode).toBe(200);
    expect(lookups().length).toBeGreaterThan(0);
  });

  it("reads rarity counts from the catalog, asking only for the names it misses", async () => {
    await refresher().refresh("gelbooru");
    upstream.reset();

    const sources = app.get(SourcesService);

    expect(await sources.tagCounts("gelbooru", ["scenery", "filler_tag_3"], ANONYMOUS)).toMatchObject({
      scenery: 16,
    });
    expect(lookups()).toEqual([]);

    await sources.tagCounts("gelbooru", ["scenery", "not_in_catalog"], ANONYMOUS);

    expect(lookups()).toHaveLength(1);
  });
});

describe("Gelbooru catalog without a server key", () => {
  it("skips cleanly: no request, the catalog untouched, one log line, no failure counted", async () => {
    const bare = await createTestApp(
      { GELBOORU_BASE_URL: upstream.url, UPSTREAM_RATE_SCALE: 100 },
      { databaseUrl: database.url }
    );

    try {
      await sql(z.unknown(), "insert into tags (source, name, category, post_count) values ('gelbooru', 'kept_tag', 'general', 3)");

      const refreshing = gelbooruOnly(bare.app);

      await refreshing.refresh("gelbooru");
      await refreshing.refreshAll();
      await refreshing.refreshEmpty();

      expect(upstream.requests).toEqual([]);
      expect(await stored()).toMatchObject([{ name: "kept_tag" }]);

      const metrics = await bare.app.get(MetricsService).render();

      expect(metrics).toMatch(/catalog_refresh_total\{source="gelbooru",result="skipped"\} 3/);
      expect(metrics).not.toMatch(/catalog_refresh_total\{source="gelbooru",result="failed"\}/);
    } finally {
      await bare.app.close();
    }
  }, 30_000);
});
