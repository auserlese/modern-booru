import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { postPageSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Database } from "../db/db.module";
import { DB } from "../db/tokens";
import { MetricsService } from "../platform/metrics/metrics.service";
import type { CatalogTag } from "../sources/adapter";
import type { SourceRegistry } from "../sources/registry";
import { CatalogRefresher } from "./catalog-refresher";
import type { MemoryCatalogScheduler } from "./catalog-scheduler";
import { CATALOG_SCHEDULER } from "./tokens";

const WEB = "http://localhost:5173";

let database: TestDatabase;
let yandere: FakeBooru;
let konachan: FakeBooru;
let e621: FakeBooru;
let danbooru: FakeDanbooru;
let app: NestFastifyApplication;
let signUps = 0;
let mailLink: (email: string) => string;

beforeAll(async () => {
  database = await createTestDatabase();
  yandere = await startFakeBooru("yandere");
  konachan = await startFakeBooru("konachan");
  e621 = await startFakeBooru("e621");
  danbooru = await startFakeDanbooru();

  const created = await createTestApp(
    { YANDERE_BASE_URL: yandere.url, KONACHAN_BASE_URL: konachan.url, E621_BASE_URL: e621.url, DANBOORU_BASE_URL: danbooru.url, UPSTREAM_RATE_SCALE: 100 },
    { databaseUrl: database.url }
  );

  app = created.app;
  mailLink = (email) => created.mail.linkTo(email);
});

afterAll(async () => {
  await app.close();
  await yandere.close();
  await konachan.close();
  await e621.close();
  await danbooru.close();
  await database.drop();
});

beforeEach(async () => {
  yandere.reset();
  konachan.reset();
  e621.reset();
  danbooru.reset();
  await sql(z.unknown(), "delete from tags");
});

async function sql<T extends z.ZodType>(
  schema: T,
  text: string,
  params: unknown[] = []
): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

const rows = z.object({
  source: z.string(),
  name: z.string(),
  category: z.string(),
  post_count: z.number(),
  first_seen_at: z.date(),
  updated_at: z.date(),
});
const catalogOf = (source: string) =>
  sql(rows, "select * from tags where source = $1 order by name", [source]);
const refresher = () => app.get(CatalogRefresher);
const tagRequests = (upstream: FakeBooru) =>
  upstream.requests.filter((path) => path.startsWith("/tag"));

async function failures() {
  const metrics = await app.get(MetricsService).render();

  return Number(
    /catalog_refresh_total\{source="yandere",result="failed"\} (\d+)/.exec(metrics)?.[1] ?? 0
  );
}

async function feedTags(source: "yandere" | "konachan") {
  const response = await app.inject({
    method: "GET",
    url: `/posts?source=${source}&q=scenery&limit=4`,
  });

  expect(response.statusCode).toBe(200);

  return postPageSchema.parse(response.json()).tagCounts;
}

describe("Catalog refresh", () => {
  it("fills an empty catalog from one tag.json?limit=0 request per Source, and boot leaves a filled one alone", async () => {
    await refresher().refreshEmpty();

    for (const upstream of [yandere, konachan]) {
      expect(tagRequests(upstream)).toEqual(["/tag.json?limit=0"]);
    }

    const stored = await catalogOf("yandere");

    expect(stored.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist" });
    expect(stored.find((tag) => tag.name === "series_x")).toMatchObject({ category: "copyright" });
    expect(stored.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character" });
    expect(stored.every((tag) => tag.post_count > 0)).toBe(true);
    expect((await catalogOf("konachan")).length).toBe(stored.length);
    expect(
      await sql(z.object({ source: z.string() }), "select distinct source from tags order by 1")
    ).toEqual(
      expect.arrayContaining([{ source: "e621" }, { source: "konachan" }, { source: "yandere" }])
    );

    await refresher().refreshEmpty();

    expect(tagRequests(yandere)).toHaveLength(1);
    expect(tagRequests(konachan)).toHaveLength(1);
  });

  it("refreshes only the Sources that are still empty at boot", async () => {
    await refresher().refresh("yandere");
    await refresher().refreshEmpty();

    expect(tagRequests(yandere)).toHaveLength(1);
    expect(tagRequests(konachan)).toHaveLength(1);
  });

  it("refreshes everything again on the daily run, keeping when a tag was first seen and dropping what the Source no longer has", async () => {
    await refresher().refreshAll();

    const before = (await catalogOf("yandere")).find((tag) => tag.name === "artist_one");

    await sql(
      z.unknown(),
      "insert into tags (source, name, category, post_count) values ('yandere', 'gone_tag', 'general', 3)"
    );
    await refresher().refreshAll();

    const after = await catalogOf("yandere");

    expect(after.some((tag) => tag.name === "gone_tag")).toBe(false);
    expect(after.find((tag) => tag.name === "artist_one")?.first_seen_at).toEqual(
      before?.first_seen_at
    );
    expect(after.find((tag) => tag.name === "artist_one")?.updated_at.getTime()).toBeGreaterThan(
      before?.updated_at.getTime() ?? Infinity
    );
    expect(tagRequests(yandere)).toHaveLength(2);
  });

  it("keeps the old catalog when the Source fails or answers an empty list, and says so in the metric", async () => {
    await refresher().refreshAll();
    await sql(
      z.unknown(),
      "insert into tags (source, name, category, post_count) values ('yandere', 'kept_tag', 'general', 3)"
    );

    const failedBefore = await failures();

    const count = (await catalogOf("yandere")).length;

    yandere.fail({ status: 500 });
    await expect(refresher().refresh("yandere")).rejects.toMatchObject({
      code: "upstream_unavailable",
    });

    yandere.fail({ status: 200, body: "[]" });
    await expect(refresher().refresh("yandere")).rejects.toMatchObject({
      code: "upstream_unavailable",
    });

    expect(await catalogOf("yandere")).toHaveLength(count);

    yandere.fail({ status: 500 });
    await expect(refresher().refreshAll()).resolves.toBeUndefined();
    expect(await catalogOf("konachan")).not.toHaveLength(0);

    expect((await failures()) - failedBefore).toBe(3);
  });

  it("stores only tags with Posts, and updates a changed category in place", async () => {
    const pages: CatalogTag[][] = [
      [
        { name: "a", category: "general", postCount: 5 },
        { name: "empty", category: "artist", postCount: 0 },
        { name: "a", category: "character", postCount: 6, sourceCategory: "4" },
      ],
    ];
    // oxlint-disable-next-line typescript/require-await
    const scan = async function* () {
      yield* pages;
    };
    // Only `info.id` and `reads.catalog` are read, so a partial adapter stands in for the real one.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/consistent-type-assertions
    const stub = {
      all: () => [{ info: { id: "yandere" }, reads: { catalog: { scan } } }],
      get: () => ({ reads: { catalog: { scan } } }),
    } as unknown as SourceRegistry;
    const direct = new CatalogRefresher(app.get<Database>(DB), stub, app.get(MetricsService));

    await direct.refresh("yandere");
    expect(await catalogOf("yandere")).toMatchObject([
      { name: "a", category: "character", post_count: 6 },
    ]);

    pages[0] = [{ name: "a", category: "artist", postCount: 7 }];
    await direct.refresh("yandere");
    expect(await catalogOf("yandere")).toMatchObject([
      { name: "a", category: "artist", post_count: 7 },
    ]);
  });
});

const storedE621 = (name: string) =>
  catalogOf("e621").then((all) => all.find((tag) => tag.name === name));

describe("e621 catalog refresh", () => {
  it("reads the daily export, not paged /tags.json, and stores the folded tags with Posts", async () => {
    await refresher().refresh("e621");

    expect(e621.requests.filter((path) => !path.startsWith("/tag_"))).toEqual(["/db_exports.json", "/data/db_export/tags.csv.gz"]);
    expect(await storedE621("felid")).toMatchObject({ category: "general", post_count: 4 });
    expect(await storedE621("contrib_user")).toMatchObject({ category: "artist", post_count: 3 });
    expect(await storedE621("invalid_tag")).toBeUndefined();
    expect(await storedE621("unused_tag")).toBeUndefined();
  });

  it("keeps the old catalog when the export does not match its checksum", async () => {
    await refresher().refresh("e621");
    await sql(
      z.unknown(),
      "insert into tags (source, name, category, post_count) values ('e621', 'kept_tag', 'general', 3)"
    );

    const count = (await catalogOf("e621")).length;

    e621.corruptExport();
    await expect(refresher().refresh("e621")).rejects.toMatchObject({ code: "upstream_unavailable" });

    expect(await catalogOf("e621")).toHaveLength(count);
    expect(await storedE621("kept_tag")).toBeDefined();
  });
});

describe("the catalog read", () => {
  it.each(["yandere", "konachan"] as const)(
    "shows %s feed chips as general until the catalog has them, then with their category",
    async (source) => {
      const bare = await feedTags(source);

      expect(bare.length).toBeGreaterThan(0);
      expect(bare.every((tag) => tag.category === "general")).toBe(true);

      await refresher().refreshAll();

      const dressed = await feedTags(source);

      expect(dressed.find((tag) => tag.name === "artist_one")).toMatchObject({
        category: "artist",
      });
      expect(dressed.find((tag) => tag.name === "series_x")).toMatchObject({
        category: "copyright",
      });
      expect(dressed.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character" });
      expect(dressed.find((tag) => tag.name === "scenery")).toMatchObject({ category: "general" });
    }
  );

  it("asks the Source for no tag at all to draw a feed, not even a summary", async () => {
    await refresher().refreshAll();
    yandere.reset();
    konachan.reset();

    await feedTags("yandere");
    await feedTags("konachan");

    expect(tagRequests(yandere)).toEqual([]);
    expect(tagRequests(konachan)).toEqual([]);
  });
});

async function signedIn() {
  signUps += 1;
  const person = { username: `nudger${signUps}`, email: `nudger${signUps}@example.test` };
  const cookies = new Map<string, string>();
  const send = async (method: "GET" | "POST", url: string, body?: unknown) => {
    const response = await app.inject({
      method,
      url,
      headers: {
        origin: WEB,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const cookie of response.cookies) {
      cookies.set(cookie.name, cookie.value);
    }

    return response;
  };

  await send("POST", "/auth/sign-up/email", {
    name: person.username,
    ...person,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login?verified=1`,
  });
  const link = new URL(mailLink(person.email));

  await send("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  return send;
}

describe("POST /catalog/refresh", () => {
  it("queues a refresh for a signed-in Account and refuses an anonymous visitor", async () => {
    const scheduler = app.get<MemoryCatalogScheduler>(CATALOG_SCHEDULER);
    const before = scheduler.nudges;

    expect(
      (await app.inject({ method: "POST", url: "/catalog/refresh", headers: { origin: WEB } }))
        .statusCode
    ).toBe(401);
    expect(scheduler.nudges).toBe(before);

    const call = await signedIn();
    const response = await call("POST", "/catalog/refresh");

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ queued: true, sweeps: [] });
    expect(scheduler.nudges).toBe(before + 1);
  });

  it("says which long sweeps are already under way, with their progress", async () => {
    await sql(
      z.unknown(),
      "insert into catalog_sweeps (source, status, pages_done, cursor) values ('gelbooru', 'waiting', 12, '1200')"
    );

    try {
      const response = await (await signedIn())("POST", "/catalog/refresh");

      expect(response.json()).toMatchObject({
        queued: true,
        sweeps: [{ source: "gelbooru", status: "waiting", pagesDone: 12 }],
      });
    } finally {
      await sql(z.unknown(), "delete from catalog_sweeps");
    }
  });
});
