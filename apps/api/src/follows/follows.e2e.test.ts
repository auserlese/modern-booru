import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import {
  type FeedPage,
  type FeedSummary,
  feedPageSchema,
  feedSummarySchema,
  followListSchema,
  followSchema,
  postPageSchema,
} from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Env } from "../config/env";
import { parseEnv } from "../config/env";
import type { MemoryFollowScheduler } from "./follow-scheduler";
import { FollowPoller } from "./follow-poller";

const WEB = "http://localhost:5173";
const TAG = "follow_a";

let database: TestDatabase;
let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;
let mail: MailBox;
let scheduler: MemoryFollowScheduler;
let counter = 0;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
});

afterAll(async () => {
  await upstream.close();
  await database.drop();
});

beforeEach(async () => {
  upstream.reset();
  await sql(z.unknown(), "truncate follow_targets, feed_seen cascade");
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(overrides: Partial<Env> = {}) {
  const created = await createTestApp(
    {
      DANBOORU_BASE_URL: upstream.url,
      // Gelbooru needs a key, and nothing here may reach the real site.
      GELBOORU_BASE_URL: "http://127.0.0.1:1",
      UPSTREAM_RATE_SCALE: 100,
      ...overrides,
    },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;
  scheduler = created.follows;

  return created.app;
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

function browser(instance: NestFastifyApplication) {
  const jar = new Map<string, string>();

  const call = async (method: Method, url: string, body?: unknown) => {
    const response = await instance.inject({
      method,
      url,
      headers: {
        origin: WEB,
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });

    for (const cookie of response.cookies) {
      if (cookie.value === "" || cookie.maxAge === 0) {
        jar.delete(cookie.name);
      } else {
        jar.set(cookie.name, cookie.value);
      }
    }

    return response;
  };

  return { call };
}

type Web = ReturnType<typeof browser>;

async function sql<T extends z.ZodType>(schema: T, text: string, params: unknown[] = []): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

async function account(instance: NestFastifyApplication, { safe = false } = {}): Promise<Web> {
  counter += 1;
  const person = { username: `watcher${counter}`, email: `watcher${counter}@example.test` };
  const web = browser(instance);

  await web.call("POST", "/auth/sign-up/email", {
    name: person.username,
    ...person,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login?verified=1`,
  });
  const link = new URL(mail.linkTo(person.email));

  await web.call("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  if (!safe) {
    await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });
  }

  return web;
}

const prefs = (blacklistMode: "hide" | "blur" | "show", safeMode: boolean) => ({
  theme: "dark",
  density: 7,
  safeMode,
  blacklistMode,
  translationNotes: true,
  visitedMarks: true,
  hoverPeek: true,
});

const follow = async (web: Web, q = TAG, kind: "tag" | "search" = "tag") => {
  const response = await web.call("POST", "/follows", { source: "danbooru", kind, q });

  return { response, follow: response.statusCode === 201 ? followSchema.parse(response.json()) : null };
};

const firstPage = async (web: Web, q: string, extra = "&limit=5") => {
  const response = await web.call("GET", `/posts?source=danbooru&q=${encodeURIComponent(q)}${extra}`);

  expect(response.statusCode).toBe(200);

  return postPageSchema.parse(response.json());
};

const feed = async (web: Web): Promise<FeedPage> => {
  const response = await web.call("GET", "/feed?limit=100");

  expect(response.statusCode).toBe(200);

  return feedPageSchema.parse(response.json());
};

const summary = async (web: Web): Promise<FeedSummary> =>
  feedSummarySchema.parse((await web.call("GET", "/feed/summary")).json());

const targetRow = () =>
  sql(
    z.object({ state: z.string(), failures: z.number(), next: z.date(), error: z.string().nullable() }),
    "select state, failures, next_poll_at as next, last_error as error from follow_targets"
  ).then(([row]) => row);

const snapshot = () =>
  sql(
    z.object({ items: z.coerce.number(), high: z.coerce.number() }),
    "select (select count(*) from feed_items) items, (select max(high_water) from follow_targets) high"
  );

const counts = () =>
  sql(
    z.object({ t: z.coerce.number(), i: z.coerce.number() }),
    "select (select count(*) from follow_targets) t, (select count(*) from feed_items) i"
  );

const pollAll = () => app?.get(FollowPoller).runDue({ force: true });
const reads = () => upstream.requests.filter((path) => path.startsWith("/posts.json") && path.includes(TAG)).length;

describe("GET /posts and Follows", () => {
  it("says on the first page whether the Account follows that search, in whatever spelling", async () => {
    const web = await account(await boot());

    upstream.addPost({ tags: TAG });
    upstream.addPost({ tags: TAG });

    expect((await firstPage(web, TAG)).follow).toBeNull();

    const { follow: created } = await follow(web);

    expect((await firstPage(web, ` ${TAG.toUpperCase()} `)).follow).toEqual({ id: created?.id });
    expect((await firstPage(web, `${TAG} other`)).follow).toBeNull();

    const { nextCursor } = await firstPage(web, TAG, "&limit=1");

    expect(nextCursor).not.toBeNull();
    expect((await firstPage(web, TAG, `&limit=1&cursor=${nextCursor}`)).follow).toBeUndefined();
  });

  it("leaves the answer out for a visitor", async () => {
    const instance = await boot();

    upstream.addPost({ tags: TAG });

    const response = await instance.inject({ method: "GET", url: `/posts?source=danbooru&q=${TAG}&limit=5` });

    expect(postPageSchema.parse(response.json()).follow).toBeUndefined();
  });
});

describe("follows and the feed", () => {
  it("takes the baseline on the first poll, then shows only newer Posts as new", async () => {
    const web = await account(await boot());

    upstream.addPost({ tags: TAG });
    upstream.addPost({ tags: TAG });

    const { follow: created } = await follow(web);

    expect(created).toMatchObject({ state: "pending", kind: "tag", q: TAG, polledAt: null });
    expect(scheduler.requested).toHaveLength(1);

    await scheduler.drain();

    expect((await web.call("GET", "/follows")).json()).toMatchObject({ items: [{ state: "ok" }] });

    const baseline = await feed(web);

    expect(baseline.items).toHaveLength(2);
    expect(baseline.items.every((item) => !item.new)).toBe(true);
    expect(await summary(web)).toEqual({ newCount: 0, followCount: 1 });

    const newest = upstream.addPost({ tags: TAG });

    await pollAll();

    const after = await feed(web);

    expect(after.items.map((item) => item.post.sourceId)).toHaveLength(3);
    expect(after.items[0]).toMatchObject({ new: true, post: { sourceId: String(newest) } });
    expect(after.items.filter((item) => item.new)).toHaveLength(1);
    expect((await summary(web)).newCount).toBe(1);
  });

  it("marks Posts seen, one at a time and all at once, and only for the Account that saw them", async () => {
    const instance = await boot();
    const [one, two] = [await account(instance), await account(instance)];

    await follow(one);
    await follow(two);
    await scheduler.drain();
    upstream.addPost({ tags: TAG });
    upstream.addPost({ tags: TAG });
    await pollAll();

    const [first] = (await feed(one)).items;

    expect((await summary(one)).newCount).toBe(2);
    expect((await one.call("POST", "/feed/seen", { postIds: [first?.post.id] })).statusCode).toBe(204);
    expect((await summary(one)).newCount).toBe(1);
    expect((await summary(two)).newCount).toBe(2);
    expect((await feed(one)).items.find((item) => item.post.id === first?.post.id)?.new).toBe(false);

    await one.call("POST", "/feed/seen-all");
    expect((await summary(one)).newCount).toBe(0);
    expect((await summary(two)).newCount).toBe(2);
  });

  it("reads a search once for every Account that follows it", async () => {
    const instance = await boot();
    const [one, two] = [await account(instance), await account(instance)];

    upstream.addPost({ tags: TAG });
    await follow(one);
    await scheduler.drain();
    await follow(two, TAG, "search");
    expect(reads()).toBe(1);

    upstream.addPost({ tags: TAG });
    const before = reads();

    await pollAll();

    expect(reads() - before).toBe(1);
    expect(await sql(z.object({ n: z.coerce.number() }), "select count(*) n from follow_targets")).toEqual([{ n: 1 }]);

    // The second Account joined after the baseline, so only the Post after it is new for them.
    expect((await feed(two)).items.filter((item) => item.new)).toHaveLength(1);
    expect((await feed(one)).items.filter((item) => item.new)).toHaveLength(1);
  });

  it("treats the same search typed a different way as the same follow", async () => {
    const web = await account(await boot());

    await follow(web, TAG, "tag");
    const again = await follow(web, `  ${TAG.toUpperCase()}  `, "search");

    expect(again.response.statusCode).toBe(409);
    expect(again.response.json()).toMatchObject({ code: "conflict" });
  });

  it("keeps each Account's follows to itself", async () => {
    const instance = await boot();
    const [owner, other] = [await account(instance), await account(instance)];
    const { follow: mine } = await follow(owner);

    expect(followListSchema.parse((await other.call("GET", "/follows")).json()).items).toHaveLength(0);
    expect((await other.call("DELETE", `/follows/${mine?.id}`)).statusCode).toBe(404);
    expect(followListSchema.parse((await owner.call("GET", "/follows")).json()).items).toHaveLength(1);
    expect((await feed(other)).items).toHaveLength(0);

    await scheduler.drain();
    await other.call("POST", "/feed/seen", { postIds: [`danbooru:${upstream.addPost({ tags: TAG })}`] });
    expect(await sql(z.object({ n: z.coerce.number() }), "select count(*) n from feed_seen")).toEqual([{ n: 0 }]);
  });

  it("needs a session", async () => {
    const instance = await boot();
    const anonymous = browser(instance);

    expect((await anonymous.call("GET", "/follows")).statusCode).toBe(401);
    expect((await anonymous.call("GET", "/feed/summary")).statusCode).toBe(401);
  });

  it("applies Safe mode and the Blacklist to the feed and the count", async () => {
    const instance = await boot();
    const adult = await account(instance);
    const careful = await account(instance, { safe: true });

    await adult.call("PUT", "/preferences", prefs("hide", false));
    await adult.call("POST", "/blacklist", { term: "gore" });
    await follow(adult);
    await follow(careful);
    await scheduler.drain();

    upstream.addPost({ tags: TAG });
    upstream.addPost({ tags: TAG, rating: "e" });
    upstream.addPost({ tags: `${TAG} gore` });
    await pollAll();

    const seenByAdult = await feed(adult);
    const seenByCareful = await feed(careful);

    expect(seenByAdult.items).toHaveLength(2);
    expect(seenByAdult.hidden).toBe(1);
    expect(seenByAdult.items.some((item) => item.post.tags.some((tag) => tag.name === "gore"))).toBe(false);
    expect(seenByCareful.items.every((item) => ["g", "s"].includes(item.post.rating))).toBe(true);
    expect(seenByCareful.items).toHaveLength(2);
    expect((await summary(adult)).newCount).toBe(2);
    expect((await summary(careful)).newCount).toBe(2);

    await adult.call("PUT", "/preferences", prefs("blur", false));
    const blurred = await feed(adult);

    expect(blurred.items).toHaveLength(3);
    expect(blurred.items.filter((item) => item.post.blacklistedBy === "gore")).toHaveLength(1);
  });

  it("pages the feed with a cursor and refuses a bad one", async () => {
    const web = await account(await boot());

    await follow(web);
    await scheduler.drain();

    for (let index = 0; index < 5; index++) {
      upstream.addPost({ tags: TAG });
    }

    await pollAll();

    const first = feedPageSchema.parse((await web.call("GET", "/feed?limit=2")).json());
    const second = feedPageSchema.parse((await web.call("GET", `/feed?limit=2&cursor=${first.nextCursor}`)).json());
    const third = feedPageSchema.parse((await web.call("GET", `/feed?limit=2&cursor=${second.nextCursor}`)).json());
    const ids = [...first.items, ...second.items, ...third.items].map((item) => item.post.id);

    expect(first.nextCursor).not.toBeNull();
    expect(third.nextCursor).toBeNull();
    expect(new Set(ids).size).toBe(5);
    expect((await web.call("GET", "/feed?cursor=nope")).statusCode).toBe(400);
  });

  it("backs off when the Source fails, calls the search failed after a few tries, and recovers", async () => {
    const web = await account(await boot({ FOLLOW_BACKOFF_SECONDS: 60, FOLLOW_FAILED_AFTER: 3 }));
    const poller = app?.get(FollowPoller);
    await follow(web);
    upstream.fail({ status: 503 }, 1000);

    const start = new Date("2030-01-01T00:00:00Z");

    await poller?.runDue({ now: start, force: true });
    expect(await targetRow()).toMatchObject({ state: "pending", failures: 1, error: "upstream_unavailable" });
    expect((await targetRow())?.next.getTime()).toBe(start.getTime() + 60_000);

    await poller?.runDue({ now: new Date(start.getTime() + 60_000), force: true });
    expect((await targetRow())?.next.getTime()).toBe(start.getTime() + 60_000 + 120_000);

    // Not due yet: nothing is read.
    const requestsBefore = upstream.requests.length;

    expect(await poller?.runDue({ now: new Date(start.getTime() + 61_000) })).toBe(0);
    expect(upstream.requests.length).toBe(requestsBefore);

    await poller?.runDue({ now: new Date(start.getTime() + 600_000), force: true });
    expect(await targetRow()).toMatchObject({ state: "failed", failures: 3 });
    expect((await web.call("GET", "/follows")).json()).toMatchObject({ items: [{ state: "failed" }] });

    upstream.reset();
    upstream.addPost({ tags: TAG });
    await pollAll();
    expect(await targetRow()).toMatchObject({ state: "ok", failures: 0, error: null });
    expect((await feed(web)).items).toHaveLength(1);
  });

  it("is idempotent: polling an unchanged Source again changes nothing", async () => {
    const web = await account(await boot());

    upstream.addPost({ tags: TAG });
    await follow(web);
    await scheduler.drain();
    upstream.addPost({ tags: TAG });
    await pollAll();

    const before = await snapshot();
    const page = await feed(web);

    await pollAll();
    await pollAll();

    expect(await snapshot()).toEqual(before);
    expect((await feed(web)).items.map((item) => [item.post.id, item.new])).toEqual(
      page.items.map((item) => [item.post.id, item.new])
    );
  });

  it("shows a Source that needs a key as needing credentials, without calling it", async () => {
    const web = await account(await boot());
    const created = await web.call("POST", "/follows", { source: "gelbooru", kind: "tag", q: "cat" });

    expect(created.statusCode).toBe(201);
    await scheduler.drain();
    expect(followListSchema.parse((await web.call("GET", "/follows")).json()).items[0]).toMatchObject({
      state: "needs_credentials",
    });
  });

  it("refuses a Query that is not valid, and a tag with spaces", async () => {
    const web = await account(await boot());

    const invalid = await follow(web, "score:>x", "search");

    expect(invalid.response.statusCode).toBe(400);
    expect(invalid.response.json()).toMatchObject({ code: "invalid_query" });
    expect((await follow(web, "two words", "tag")).response.statusCode).toBe(400);
  });

  it("asks Danbooru once about a search past its keyless limit, and refuses the follow when Danbooru does", async () => {
    const web = await account(await boot());

    const over = await follow(web, "1girl solo highres", "search");

    // Polls read without a key, so Danbooru's own refusal is the answer now rather than a follow that never updates.
    expect(over.response.statusCode).toBe(422);
    expect(over.response.json()).toMatchObject({ code: "tag_limit_exceeded" });
    expect(followListSchema.parse((await web.call("GET", "/follows")).json()).items).toEqual([]);
  });

  it("stops polling and drops the feed rows when the last follower leaves", async () => {
    const instance = await boot();
    const [one, two] = [await account(instance), await account(instance)];
    const { follow: a } = await follow(one);
    const { follow: b } = await follow(two);

    await scheduler.drain();

    expect((await one.call("DELETE", `/follows/${a?.id}`)).statusCode).toBe(204);
    expect((await counts())[0]?.t).toBe(1);
    expect((await two.call("DELETE", `/follows/${b?.id}`)).statusCode).toBe(204);
    expect(await counts()).toEqual([{ t: 0, i: 0 }]);
  });

  it("trims the stored feed to the configured size", async () => {
    const web = await account(await boot({ FOLLOW_FEED_KEEP: 20 }));

    await follow(web);
    await scheduler.drain();

    for (let index = 0; index < 25; index++) {
      upstream.addPost({ tags: TAG });
    }

    await pollAll();
    expect((await feed(web)).items).toHaveLength(20);
  });
});

describe("the test-only poll endpoint", () => {
  it("answers 404 unless it is turned on", async () => {
    const web = await account(await boot({ FOLLOW_TEST_ENDPOINT: false }));

    expect((await web.call("POST", "/test/follows/poll")).statusCode).toBe(404);
  });

  it("polls when it is on, and the environment refuses it in production", async () => {
    const web = await account(await boot());

    await follow(web);
    expect((await web.call("POST", "/test/follows/poll")).json()).toEqual({ polled: 1 });

    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      REDIS_URL: "redis://localhost:6379",
      IMAGOR_SECRET: "0123456789abcdef0123",
      AUTH_SECRET: "0123456789abcdef0123456789abcdef",
    };

    expect(() => parseEnv({ ...base, FOLLOW_TEST_ENDPOINT: "true", NODE_ENV: "production" })).toThrow(/FOLLOW_TEST_ENDPOINT/);
    expect(parseEnv({ ...base, FOLLOW_TEST_ENDPOINT: "true", NODE_ENV: "development" }).FOLLOW_TEST_ENDPOINT).toBe(true);
  });
});

