import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Database } from "../db/db.module";
import { DB } from "../db/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { MetricsService } from "../platform/metrics/metrics.service";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { CatalogRefresher } from "./catalog-refresher";

const SERVER_KEY = { user: "42", secret: "server-key-for-tests" };
const PAUSE = inMilliseconds(1, TIME_UNIT.HOUR);

let database: TestDatabase;
let upstream: FakeBooru;
let app: NestFastifyApplication;
let clock = new Date();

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
  clock = new Date();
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

/** A fresh refresher each call is a process restart: nothing but the database carries a sweep over. */
const refresher = (pagesPerBurst = 1) => {
  const registry = app.get<SourceRegistry>(SOURCE_REGISTRY);

  return new CatalogRefresher(
    app.get<Database>(DB),
    { ...registry, all: () => [registry.get("gelbooru")] },
    app.get(MetricsService),
    { pacing: { pagesPerBurst, pauseMs: PAUSE, jitter: 0 }, now: () => clock, random: () => 0.5 }
  );
};
const later = (ms = PAUSE + 1) => {
  clock = new Date(clock.getTime() + ms);
};
const sweepRow = async () =>
  (
    await sql(
      z.object({ status: z.string(), cursor: z.string().nullable(), pages_done: z.number(), last_error: z.string().nullable() }),
      "select status, cursor, pages_done, last_error from catalog_sweeps where source = 'gelbooru'"
    )
  )[0];
const stored = async () =>
  (await sql(z.object({ n: z.coerce.number() }), "select count(*) as n from tags where source = 'gelbooru'"))[0]?.n;
const afterIds = () =>
  upstream.requests
    .map((path) => new URL(path, "http://x").searchParams)
    .filter((params) => params.get("s") === "tag" && params.has("after_id"))
    .map((params) => Number(params.get("after_id")));

describe("a paced Catalog refresh", () => {
  it("reads a burst, pauses, and resumes from the cursor until the sweep completes", async () => {
    await refresher().refresh("gelbooru");

    expect(afterIds()).toEqual([0]);
    expect(await stored()).toBe(98);
    expect(await sweepRow()).toMatchObject({ status: "waiting", pages_done: 1 });

    for (let burst = 2; burst <= 3; burst++) {
      later();
      // oxlint-disable-next-line no-await-in-loop
      await refresher().refresh("gelbooru", { force: false });
      // oxlint-disable-next-line no-await-in-loop
      expect(await sweepRow()).toMatchObject({ status: "waiting", pages_done: burst });
    }

    // The end of the list is an empty page, which the fourth burst reads.
    later();
    await refresher().refresh("gelbooru", { force: false });

    const ids = afterIds();

    expect(ids).toHaveLength(4);
    expect(ids[0]).toBe(0);
    expect(ids.slice(1).every((id, index) => id > (ids[index] ?? 0))).toBe(true);
    expect(await sweepRow()).toMatchObject({ status: "done", cursor: null, pages_done: 3 });
    expect(await stored()).toBe(244);
  });

  it("does nothing when asked again while the sweep waits for its next burst, or while a burst is running", async () => {
    await refresher().refresh("gelbooru");
    upstream.reset();

    const one = refresher(5);

    await one.refresh("gelbooru");
    await one.refresh("gelbooru", { force: true });
    expect(upstream.requests).toEqual([]);

    later();

    const results = await Promise.all([one.refresh("gelbooru"), one.refresh("gelbooru")]);

    // One burst of five pages reaches the end (two pages, then the empty one); the other call found one running.
    expect(results.map((result) => result.written).toSorted((a, b) => a - b)).toEqual([0, 146]);
    expect(await sweepRow()).toMatchObject({ status: "done" });
  });

  it("resumes after a crash or an upstream error from the stored cursor, not from the start", async () => {
    await refresher().refresh("gelbooru");

    const { cursor } = (await sweepRow()) ?? {};

    expect(cursor).toBeTruthy();

    later();
    upstream.fail({ status: 500 });
    await expect(refresher().refresh("gelbooru")).rejects.toMatchObject({ code: "upstream_unavailable" });
    expect(await sweepRow()).toMatchObject({ status: "waiting", cursor, pages_done: 1, last_error: "upstream_unavailable" });

    // A failed burst waits a pause too.
    upstream.reset();
    await refresher().refresh("gelbooru", { force: false });
    expect(upstream.requests).toEqual([]);

    later();
    await refresher().refresh("gelbooru", { force: false });

    expect(afterIds()).toEqual([Number(cursor)]);
    expect(await sweepRow()).toMatchObject({ status: "waiting", pages_done: 2, last_error: null });
  });

  it("resumes a burst a crash cut short: a row left running is due, and its cursor is kept", async () => {
    await refresher().refresh("gelbooru");
    await sql(z.unknown(), "update catalog_sweeps set status = 'running', next_run_at = $1", [new Date(clock.getTime() - 1)]);
    upstream.reset();

    await refresher().refresh("gelbooru", { force: false });

    expect(afterIds()[0]).toBeGreaterThan(0);
  });

  it("prunes what the sweep did not touch only when the sweep completes", async () => {
    await sql(
      z.unknown(),
      "insert into tags (source, name, category, post_count, updated_at) values ('gelbooru', 'gone_from_source', 'general', 3, '2020-01-01')"
    );

    const gone = () => sql(z.unknown(), "select 1 from tags where name = 'gone_from_source'");

    await refresher().refresh("gelbooru");

    // Three bursts have read every tag the Source has; the fourth finds the end.
    for (let burst = 0; burst < 2; burst++) {
      // oxlint-disable-next-line no-await-in-loop
      expect(await gone()).toHaveLength(1);
      later();
      // oxlint-disable-next-line no-await-in-loop
      await refresher().refresh("gelbooru", { force: false });
    }

    expect(await gone()).toHaveLength(1);
    expect(await stored()).toBe(245);

    later();
    await refresher().refresh("gelbooru", { force: false });

    expect(await stored()).toBe(244);
    expect(await gone()).toEqual([]);
  });

  it("starts the next sweep from the schedule only after the Source's interval, but at once for a nudge", async () => {
    await refresher(10).refresh("gelbooru");
    expect(await sweepRow()).toMatchObject({ status: "done" });
    upstream.reset();

    later(inMilliseconds(6, TIME_UNIT.DAY));
    await refresher(10).refreshAll();
    expect(upstream.requests).toEqual([]);

    later(inMilliseconds(2, TIME_UNIT.DAY));
    await refresher(10).refreshAll();
    expect(afterIds()[0]).toBe(0);

    upstream.reset();
    await refresher(10).refreshAll({ force: true });
    expect(afterIds()[0]).toBe(0);
  });

  it("lists the sweeps under way and leaves none behind when the key is refused before a first page", async () => {
    await refresher().refresh("gelbooru");

    const [progress] = await refresher().inProgress();

    expect(progress).toMatchObject({ source: "gelbooru", status: "waiting", pagesDone: 1 });
    expect(Date.parse(progress?.resumeAt ?? "") - clock.getTime()).toBe(PAUSE);

    await sql(z.unknown(), "delete from catalog_sweeps");
    upstream.fail({ status: 401 });
    await expect(refresher().refresh("gelbooru")).resolves.toMatchObject({ written: 0 });
    expect(await sweepRow()).toBeUndefined();
    expect(await refresher().inProgress()).toEqual([]);
  });

  it("keeps a sweep's progress when the key is refused part way, and tries again after a pause", async () => {
    await refresher().refresh("gelbooru");
    later();
    upstream.fail({ status: 401 });
    await expect(refresher().refresh("gelbooru")).resolves.toMatchObject({ written: 0 });
    expect(await sweepRow()).toMatchObject({ status: "waiting", pages_done: 1, last_error: "forbidden" });
    expect(await stored()).toBe(98);
  });

  it("is declared by Gelbooru alone: every other Source keeps its single run", () => {
    const paced = app
      .get<SourceRegistry>(SOURCE_REGISTRY)
      .all()
      .filter((adapter) => adapter.reads.catalog?.pacing)
      .map((adapter) => adapter.info.id);

    expect(paced).toEqual(["gelbooru"]);
  });

  it("waits out a rate limit by the Source's own Retry-After", async () => {
    await refresher().refresh("gelbooru");
    later();
    upstream.fail({ status: 429, headers: { "retry-after": "7200" } }, 5);
    await expect(refresher().refresh("gelbooru")).rejects.toMatchObject({ code: "upstream_rate_limited" });

    const [row] = await sql(z.object({ wait: z.coerce.number() }), "select extract(epoch from next_run_at) * 1000 as wait from catalog_sweeps");

    expect((row?.wait ?? 0) - clock.getTime()).toBeGreaterThanOrEqual(7_200_000 - 1000);
  });
});
