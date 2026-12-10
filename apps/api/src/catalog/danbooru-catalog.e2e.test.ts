import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeCatalogTag, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { DB } from "../db/tokens";
import { MetricsService } from "../platform/metrics/metrics.service";
import { ANONYMOUS } from "../auth/viewer";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { SourcesService } from "../sources/sources.service";
import { CatalogRefresher } from "./catalog-refresher";

let database: TestDatabase;
let upstream: FakeDanbooru;
let app: NestFastifyApplication;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
  app = (
    await createTestApp({ DANBOORU_BASE_URL: upstream.url, UPSTREAM_RATE_SCALE: 100 }, { databaseUrl: database.url })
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
  sql(z.object({ name: z.string(), category: z.string(), post_count: z.number() }), "select name, category, post_count from tags where source = 'danbooru' order by name");
const refresher = () => app.get(CatalogRefresher);
const tagRequests = () => upstream.requests.map((path) => decodeURIComponent(path)).filter((path) => path.startsWith("/tags.json"));
const lookups = () => tagRequests().filter((path) => path.includes("name_comma"));
const row = (id: number, name: string, postCount: number, updatedAt: string, category = 0): FakeCatalogTag => ({
  id,
  name,
  category,
  post_count: postCount,
  updated_at: updatedAt,
});

describe("Danbooru catalog refresh", () => {
  it("fills the catalog with the tags that have Posts, categories 0/1/3/4/5 as ours", async () => {
    upstream.setCatalog([
      row(1, "scenery", 10, "2026-01-01T00:00:00Z", 0),
      row(2, "some_artist", 3, "2026-01-01T00:00:00Z", 1),
      row(3, "some_series", 4, "2026-01-01T00:00:00Z", 3),
      row(4, "some_character", 5, "2026-01-01T00:00:00Z", 4),
      row(5, "absurdres", 6, "2026-01-01T00:00:00Z", 5),
      row(6, "nothing", 0, "2026-01-01T00:00:00Z"),
    ]);

    await refresher().refresh("danbooru");

    expect(await stored()).toEqual([
      { name: "absurdres", category: "meta", post_count: 6 },
      { name: "scenery", category: "general", post_count: 10 },
      { name: "some_artist", category: "artist", post_count: 3 },
      { name: "some_character", category: "character", post_count: 5 },
      { name: "some_series", category: "copyright", post_count: 4 },
    ]);
  });

  it("then refreshes by updated_at, applying changes, new tags and tags that lost their Posts, and prunes nothing", async () => {
    upstream.setCatalog([row(1, "kept", 10, "2026-01-01T00:00:00Z"), row(2, "changes", 3, "2026-01-01T00:00:00Z"), row(3, "empties", 4, "2026-01-01T00:00:00Z")]);
    await refresher().refresh("danbooru");
    upstream.reset();

    const now = new Date().toISOString();

    upstream.setCatalog([
      row(1, "kept", 10, "2026-01-01T00:00:00Z"),
      row(2, "changes", 30, now, 4),
      row(3, "empties", 0, now),
      row(4, "arrives", 2, now),
    ]);

    const result = await refresher().refresh("danbooru");

    expect(result).toMatchObject({ written: 2, removed: 1 });
    expect(tagRequests()).toHaveLength(1);
    expect(tagRequests()[0]).toMatch(/search\[updated_at\]=>\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    expect(tagRequests()[0]).not.toContain("hide_empty");
    expect(await stored()).toEqual([
      { name: "arrives", category: "general", post_count: 2 },
      { name: "changes", category: "character", post_count: 30 },
      { name: "kept", category: "general", post_count: 10 },
    ]);
  });

  it("sweeps everything again once the last full sweep is a week old, which also corrects counts a delta cannot see", async () => {
    upstream.setCatalog([row(1, "drifts", 10, "2026-01-01T00:00:00Z"), row(2, "removed", 3, "2026-01-01T00:00:00Z")]);
    await refresher().refresh("danbooru");
    await sql(z.unknown(), "update catalog_sweeps set started_at = now() - interval '8 days'");
    upstream.reset();
    upstream.setCatalog([row(1, "drifts", 99, "2026-01-01T00:00:00Z")]);

    await refresher().refresh("danbooru");

    expect(tagRequests().every((path) => path.includes("hide_empty") && !path.includes("updated_at"))).toBe(true);
    expect(await stored()).toEqual([{ name: "drifts", category: "general", post_count: 99 }]);
  });

  it("keeps the old catalog when Danbooru fails", async () => {
    upstream.setCatalog([row(1, "kept", 10, "2026-01-01T00:00:00Z")]);
    await refresher().refresh("danbooru");
    await sql(z.unknown(), "update catalog_sweeps set started_at = now() - interval '8 days'");
    upstream.fail({ status: 503 });

    await expect(refresher().refresh("danbooru")).rejects.toMatchObject({ code: "upstream_unavailable" });
    expect(await stored()).toHaveLength(1);
  });
});

/** A refresher whose Danbooru scan throws after `pages` pages, as a killed worker would stop it. */
const danbooruOnly = () => {
  const registry = app.get<SourceRegistry>(SOURCE_REGISTRY);

  return new CatalogRefresher(app.get(DB), { ...registry, all: () => [registry.get("danbooru")] }, app.get(MetricsService));
};
const interruptedAfter = (pages: number) => {
  const registry = app.get<SourceRegistry>(SOURCE_REGISTRY);
  const adapter = registry.get("danbooru");
  const catalog = adapter.reads.catalog;

  if (!catalog) {
    throw new Error("danbooru has a catalog");
  }

  const wrapped = {
    ...adapter,
    reads: {
      ...adapter.reads,
      catalog: {
        ...catalog,
        async *scan(...args: Parameters<typeof catalog.scan>) {
          let read = 0;

          for await (const page of catalog.scan(...args)) {
            if (read === pages) {
              throw new Error("worker killed");
            }

            read += 1;
            yield page;
          }
        },
      },
    },
  };
  const get: SourceRegistry["get"] = (id) => (id === "danbooru" ? wrapped : registry.get(id));

  return new CatalogRefresher(app.get(DB), { ...registry, get, all: () => [wrapped] }, app.get(MetricsService));
};
const many = (count: number, updatedAt = "2026-01-01T00:00:00Z") =>
  Array.from({ length: count }, (_, index) => row(index + 1, `tag_${index + 1}`, 5, updatedAt));
const sweepStatus = async () =>
  (await sql(z.object({ status: z.string() }), "select status from catalog_sweeps where source = 'danbooru'"))[0]?.status;

describe("an interrupted full sweep", () => {
  it("is redone in full, never continued as a delta, and ends with every tag", async () => {
    upstream.setCatalog(many(2500));

    await expect(interruptedAfter(1).refresh("danbooru")).rejects.toThrow("worker killed");
    expect(await stored()).toHaveLength(1000);
    expect(await sweepStatus()).toBe("running");

    upstream.reset();
    upstream.setCatalog(many(2500));
    await refresher().refresh("danbooru");

    expect(tagRequests().every((path) => path.includes("hide_empty") && !path.includes("updated_at"))).toBe(true);
    expect(await stored()).toHaveLength(2500);
    expect(await sweepStatus()).toBe("done");
  });

  it("prunes nothing while the sweep is partial", async () => {
    upstream.setCatalog(many(2500));
    await refresher().refresh("danbooru");
    await sql(z.unknown(), "update catalog_sweeps set started_at = now() - interval '8 days'");
    upstream.reset();
    upstream.setCatalog(many(2500).slice(1000));

    await expect(interruptedAfter(1).refresh("danbooru")).rejects.toThrow("worker killed");

    expect(await stored()).toHaveLength(2500);
    expect(await sweepStatus()).toBe("running");
  });

  it("is what boot-if-empty repairs, and only once it is repaired is the catalog left alone", async () => {
    upstream.setCatalog(many(2500));
    await expect(interruptedAfter(1).refresh("danbooru")).rejects.toThrow("worker killed");
    upstream.reset();
    upstream.setCatalog(many(2500));

    await danbooruOnly().refreshEmpty();
    expect(await stored()).toHaveLength(2500);

    upstream.reset();
    await danbooruOnly().refreshEmpty();
    expect(tagRequests()).toEqual([]);
  });

  it("does not start a second sweep for a Source already being swept", async () => {
    upstream.setCatalog(many(2500));

    const [first, second] = await Promise.all([refresher().refresh("danbooru"), refresher().refresh("danbooru")]);

    expect(first.written + second.written).toBe(2500);
    expect(tagRequests().filter((path) => path.includes("hide_empty"))).toHaveLength(3);
  });
});

describe("a completed full sweep", () => {
  it("is followed by a delta within a week", async () => {
    upstream.setCatalog(many(1500));
    await refresher().refresh("danbooru");
    upstream.reset();
    upstream.setCatalog(many(1500));

    await refresher().refresh("danbooru");

    expect(tagRequests()).toHaveLength(1);
    expect(tagRequests()[0]).toContain("updated_at");
  });

  it("is missing for tags that predate sweep records, so the first refresh is a full one, once", async () => {
    upstream.setCatalog(many(1500));
    await refresher().refresh("danbooru");
    await sql(z.unknown(), "delete from catalog_sweeps");
    upstream.reset();
    upstream.setCatalog(many(1500));

    await danbooruOnly().refreshEmpty();
    expect(tagRequests().every((path) => !path.includes("updated_at"))).toBe(true);
    expect(await sweepStatus()).toBe("done");

    upstream.reset();
    await danbooruOnly().refreshEmpty();
    expect(tagRequests()).toEqual([]);
  });
});

describe("reading counts from the Danbooru catalog", () => {
  const names = ["scenery", "hatsune_miku", "no_humans", "no_such_tag_anywhere"];

  it("gives rarity the same counts as the Source did, without asking the Source for them", async () => {
    const sources = app.get(SourcesService);
    const fromSource = await sources.tagCounts("danbooru", names, ANONYMOUS);

    expect(fromSource).toMatchObject({ scenery: 76801, hatsune_miku: 149870 });
    expect(lookups().length).toBeGreaterThan(0);

    await refresher().refresh("danbooru");
    upstream.reset();
    upstream.refuseTagLookups(true);

    expect(await sources.tagCounts("danbooru", names.slice(0, 3), ANONYMOUS)).toEqual(
      Object.fromEntries(Object.entries(fromSource).filter(([name]) => names.slice(0, 3).includes(name)))
    );
    expect(lookups()).toEqual([]);
  });

  it("still asks the Source for the names the catalog does not hold", async () => {
    const sources = app.get(SourcesService);

    await refresher().refresh("danbooru");
    await sql(z.unknown(), "delete from tags where name = 'no_humans'");
    upstream.reset();

    expect(await sources.tagCounts("danbooru", ["scenery", "no_humans"], ANONYMOUS)).toEqual({ scenery: 76801, no_humans: 244307 });
    expect(lookups()).toEqual(["/tags.json?search[name_comma]=no_humans&only=name,category,post_count&limit=1"]);
  });

  it("looks up relations for a search past the limit from the catalog, with tag lookups refused", async () => {
    await refresher().refresh("danbooru");
    upstream.reset();
    upstream.refuseTagLookups(true);

    // Three tags against Danbooru's two-tag limit: the catalog is asked whether relations shorten the search,
    // and with none that do, the whole search goes to Danbooru, which refuses it.
    const response = await app.inject({
      method: "GET",
      url: "/posts?source=danbooru&q=no_humans+scenery+hatsune_miku&limit=4",
    });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "tag_limit_exceeded" });
    expect(lookups()).toEqual([]);
  });
});
