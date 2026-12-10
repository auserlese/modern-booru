import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postPageSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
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
  await sql(z.unknown(), "delete from tag_relations");
});

async function sql<T extends z.ZodType>(schema: T, text: string, params: unknown[] = []): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

const edges = () =>
  sql(z.object({ kind: z.string(), antecedent: z.string(), consequent: z.string() }), "select kind, antecedent, consequent from tag_relations order by kind, antecedent");
const sweep = () => app.get(CatalogRefresher).refresh("danbooru");
const relationRequests = () =>
  upstream.requests.map((path) => decodeURIComponent(path)).filter((path) => path.startsWith("/tag_aliases") || path.startsWith("/tag_implications"));
const liveLookups = () => relationRequests().filter((path) => path.includes("antecedent_name_comma"));
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

async function search(q: string) {
  const response = await app.inject({ method: "GET", url: `/posts?source=danbooru&q=${encodeURIComponent(q)}&limit=4` });

  expect(response.statusCode).toBe(200);

  return postPageSchema.parse(response.json()).applied;
}

describe("Danbooru relations sweep", () => {
  it("copies the active aliases and implications, the Source's own creation time included", async () => {
    upstream.setRelations({
      aliases: [{ antecedent: "old_name", consequent: "new_name" }],
      implications: [{ antecedent: "oak", consequent: "tree", created_at: daysAgo(1) }],
    });

    await sweep();

    expect(await edges()).toEqual([
      { kind: "alias", antecedent: "old_name", consequent: "new_name" },
      { kind: "implication", antecedent: "oak", consequent: "tree" },
    ]);
    expect(
      await sql(z.object({ young: z.boolean() }), "select created_at > now() - interval '2 days' as young from tag_relations where kind = 'implication'")
    ).toEqual([{ young: true }]);
  });

  it("pages by id bound, and drops an edge the Source no longer lists", async () => {
    const many = Array.from({ length: 2500 }, (_, index) => ({ antecedent: `child_${index}`, consequent: `parent_${index}` }));

    upstream.setRelations({ aliases: [{ antecedent: "gone", consequent: "kept" }], implications: many });
    await sweep();
    expect(await edges()).toHaveLength(2501);

    upstream.setRelations({ aliases: [{ antecedent: "other", consequent: "kept" }], implications: many.slice(0, 5) });
    await sweep();
    expect(await edges()).toHaveLength(6);
  });

  it("keeps the old edges when the Source fails halfway", async () => {
    upstream.setRelations({ aliases: [{ antecedent: "a", consequent: "b" }], implications: [{ antecedent: "c", consequent: "d" }] });
    await sweep();
    upstream.setRelations({ aliases: [], implications: [{ antecedent: "e", consequent: "f" }] });
    upstream.fail({ status: 503 }, 5);

    await expect(sweep()).rejects.toMatchObject({ code: "upstream_unavailable" });
    expect(await edges()).toEqual([
      { kind: "alias", antecedent: "a", consequent: "b" },
      { kind: "implication", antecedent: "c", consequent: "d" },
    ]);
  });
});

describe("compressing a Danbooru search with the catalog's relations", () => {
  it("fits three tags into the two-tag limit through an alias and an implication, without asking the Source", async () => {
    upstream.setRelations({
      aliases: [{ antecedent: "c1_old", consequent: "c1_new" }],
      implications: [{ antecedent: "c1_child", consequent: "c1_parent", created_at: daysAgo(30) }],
    });
    await sweep();
    upstream.requests.length = 0;

    const applied = await search("c1_old c1_child c1_parent");

    expect(applied.local).toEqual([]);
    expect(applied.upstream.split(" ").toSorted()).toEqual(["c1_child", "c1_new"]);
    expect(relationRequests()).toEqual([]);
  });

  it("follows implications more than one level deep", async () => {
    upstream.setRelations({
      implications: [
        { antecedent: "c2_a", consequent: "c2_b", created_at: daysAgo(30) },
        { antecedent: "c2_b", consequent: "c2_c", created_at: daysAgo(30) },
      ],
    });
    await sweep();

    const applied = await search("c2_a c2_c scenery");

    expect(applied.local).toEqual([]);
    expect(applied.upstream.split(" ").toSorted()).toEqual(["c2_a", "scenery"]);
  });

  it("ignores an implication younger than seven days, then asks the Source once to be sure", async () => {
    upstream.setRelations({ implications: [{ antecedent: "c3_child", consequent: "c3_parent", created_at: daysAgo(2) }] });
    await sweep();
    upstream.requests.length = 0;

    const applied = await search("c3_child c3_parent scenery");

    // The live answer knows the edge, so the Query fits; the catalog alone would have left a term to filter locally.
    expect(applied.local).toEqual([]);
    // One lookup round: the alias request is asked once, and the implication request walks its levels.
    expect(liveLookups().filter((path) => path.startsWith("/tag_aliases"))).toHaveLength(1);
  });

  it("does not ask the Source for relations when no young implication touches the search", async () => {
    upstream.setRelations({ implications: [{ antecedent: "c4_other", consequent: "c4_elsewhere", created_at: daysAgo(2) }] });
    await sweep();
    upstream.requests.length = 0;

    const response = await app.inject({ method: "GET", url: "/posts?source=danbooru&q=c4_x+c4_y+c4_z&limit=4" });

    // No relation shrinks it to two tags, so Danbooru gets all three and refuses them; nothing is filtered around.
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "tag_limit_exceeded" });
    expect(relationRequests()).toEqual([]);
  });

  it("asks the Source for relations when the last full sweep is older than 48 hours", async () => {
    upstream.setRelations({ implications: [{ antecedent: "c5_child", consequent: "c5_parent", created_at: daysAgo(30) }] });
    await sweep();
    await sql(z.unknown(), "update tag_relations set updated_at = now() - interval '49 hours'");
    upstream.requests.length = 0;

    const applied = await search("c5_child c5_parent scenery");

    expect(applied.local).toEqual([]);
    expect(liveLookups().length).toBeGreaterThan(0);
  });

  it("asks the Source when no sweep has happened yet", async () => {
    upstream.setRelations({ implications: [{ antecedent: "c6_child", consequent: "c6_parent", created_at: daysAgo(30) }] });

    const applied = await search("c6_child c6_parent scenery");

    expect(applied.local).toEqual([]);
    expect(liveLookups().length).toBeGreaterThan(0);
  });
});
