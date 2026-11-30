import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postPageSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { CatalogRefresher } from "./catalog-refresher";

let database: TestDatabase;
let upstream: FakeBooru;
let app: NestFastifyApplication;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeBooru("e621");
  app = (
    await createTestApp({ E621_BASE_URL: upstream.url, UPSTREAM_RATE_SCALE: 100 }, { databaseUrl: database.url })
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
  sql(z.object({ kind: z.string(), antecedent: z.string(), consequent: z.string() }), "select kind, antecedent, consequent from tag_relations where source = 'e621' order by kind, antecedent");
const sweep = () => app.get(CatalogRefresher).refresh("e621");
const relationRequests = () =>
  upstream.requests.map((path) => decodeURIComponent(path)).filter((path) => path.startsWith("/tag_aliases") || path.startsWith("/tag_implications"));
const liveLookups = () => relationRequests().filter((path) => path.includes("antecedent_name"));
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

/** Thirty-six names no relation touches, so a Query that adds the three given terms is two over e621's 38-tag limit. */
const fillers = (prefix: string) => Array.from({ length: 36 }, (_, index) => `${prefix}_${index}`);

async function search(terms: string[]) {
  const response = await app.inject({
    method: "GET",
    url: `/posts?source=e621&q=${encodeURIComponent(terms.join(" "))}&limit=4`,
  });

  expect(response.statusCode).toBe(200);

  return postPageSchema.parse(response.json()).applied;
}

describe("e621 relations sweep", () => {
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
      await sql(z.object({ young: z.boolean() }), "select created_at > now() - interval '2 days' as young from tag_relations where source = 'e621' and kind = 'implication'")
    ).toEqual([{ young: true }]);
  });

  it("pages by id bound at 320 rows, and drops an edge the Source no longer lists", async () => {
    const many = Array.from({ length: 700 }, (_, index) => ({ antecedent: `child_${index}`, consequent: `parent_${index}` }));

    upstream.setRelations({ aliases: [{ antecedent: "gone", consequent: "kept" }], implications: many });
    upstream.requests.length = 0;
    await sweep();
    expect(await edges()).toHaveLength(701);

    const asked = relationRequests().filter((path) => path.startsWith("/tag_implications"));

    expect(asked).toHaveLength(3);
    expect(asked.every((path) => path.includes("limit=320") && path.includes("search[status]=active"))).toBe(true);
    expect(asked[1]).toContain("page=b381");

    upstream.setRelations({ aliases: [{ antecedent: "other", consequent: "kept" }], implications: many.slice(0, 5) });
    await sweep();
    expect(await edges()).toHaveLength(6);
  });

  it("keeps the old edges when the Source fails halfway", async () => {
    upstream.setRelations({ aliases: [{ antecedent: "a", consequent: "b" }], implications: [{ antecedent: "c", consequent: "d" }] });
    await sweep();
    upstream.setRelations({ aliases: [], implications: [{ antecedent: "e", consequent: "f" }] });
    // 500, not 503: e621 reads 503 as "slow down" and the client would then refuse every later request for a while.
    upstream.fail({ status: 500, path: "/tag_implications" }, 5);

    await expect(sweep()).rejects.toMatchObject({ code: "upstream_unavailable" });
    expect(await edges()).toEqual([
      { kind: "alias", antecedent: "a", consequent: "b" },
      { kind: "implication", antecedent: "c", consequent: "d" },
    ]);
  });

  it("keeps the old edges when the Source lists none", async () => {
    upstream.setRelations({ aliases: [{ antecedent: "a", consequent: "b" }], implications: [] });
    await sweep();
    upstream.setRelations({ aliases: [], implications: [] });

    await expect(sweep()).rejects.toMatchObject({ code: "upstream_unavailable" });
    expect(await edges()).toEqual([{ kind: "alias", antecedent: "a", consequent: "b" }]);
  });
});

describe("e621 knowledge from the catalog's relations", () => {
  it("fits an over-long search through an alias and an implication without asking the Source for relations", async () => {
    upstream.setRelations({
      aliases: [{ antecedent: "e1_old", consequent: "e1_new" }],
      implications: [{ antecedent: "e1_child", consequent: "e1_parent", created_at: daysAgo(30) }],
    });
    await sweep();
    upstream.requests.length = 0;

    const applied = await search([...fillers("e1"), "e1_old", "e1_child", "e1_parent"]);

    expect(applied.local).toEqual([]);
    expect(applied.upstream.split(" ")).toContain("e1_new");
    expect(applied.upstream.split(" ")).not.toContain("e1_parent");
    expect(relationRequests()).toEqual([]);
  });

  it("follows implications more than one level deep", async () => {
    upstream.setRelations({
      implications: [
        { antecedent: "e2_a", consequent: "e2_b", created_at: daysAgo(30) },
        { antecedent: "e2_b", consequent: "e2_c", created_at: daysAgo(30) },
      ],
    });
    await sweep();
    upstream.requests.length = 0;

    const applied = await search([...fillers("e2"), "e2_a", "e2_b", "e2_c"]);

    expect(applied.local).toEqual([]);
    expect(applied.upstream.split(" ")).toContain("e2_a");
    expect(applied.upstream.split(" ")).not.toContain("e2_c");
    expect(relationRequests()).toEqual([]);
  });

  it("ignores an implication younger than seven days, then asks the Source once to be sure", async () => {
    upstream.setRelations({ implications: [{ antecedent: "e3_child", consequent: "e3_parent", created_at: daysAgo(2) }] });
    await sweep();
    upstream.requests.length = 0;

    const applied = await search([...fillers("e3"), "e3_child", "e3_parent", "e3_x"]);

    expect(applied.local).toEqual([]);
    expect(liveLookups().filter((path) => path.startsWith("/tag_aliases"))).toHaveLength(1);
  });

  it("asks the Source for relations when the last full sweep is older than 48 hours", async () => {
    upstream.setRelations({ implications: [{ antecedent: "e5_child", consequent: "e5_parent", created_at: daysAgo(30) }] });
    await sweep();
    await sql(z.unknown(), "update tag_relations set updated_at = now() - interval '49 hours' where source = 'e621'");
    upstream.requests.length = 0;

    const applied = await search([...fillers("e5"), "e5_child", "e5_parent", "e5_x"]);

    expect(applied.local).toEqual([]);
    expect(liveLookups().length).toBeGreaterThan(0);
  });
});
