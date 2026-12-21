import "reflect-metadata";

import { randomBytes } from "node:crypto";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { historyStatusSchema, sourceListSchema, tasteProfileSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { FAKE_DANBOORU_KEY, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { SourceRegistry } from "../sources/registry";
import { SOURCE_REGISTRY } from "../sources/tokens";
import { HistoryImporter } from "./history-importer";
import { IMPORT_SHARE, JITTER } from "./pace";

const WEB = "http://localhost:5173";
const MASTER = randomBytes(32).toString("base64");
const KEY = { user: FAKE_DANBOORU_KEY.user, key: FAKE_DANBOORU_KEY.secret };
const [FAV_A, FAV_B, UP, DOWN] = [12607104, 12606686, 12606674, 12606671];

let database: TestDatabase;
let upstream: FakeDanbooru;
let app: NestFastifyApplication | undefined;
let mail: MailBox;
let counter = 0;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
});

afterAll(async () => {
  await upstream.close();
  await database.drop();
});

beforeEach(() => {
  upstream.reset();
  upstream.setHistory({ favorites: [FAV_A, FAV_B], votes: { [UP]: 1, [DOWN]: -1 } });
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot() {
  const created = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, GELBOORU_BASE_URL: "http://127.0.0.1:1", CREDENTIAL_MASTER_KEY: MASTER, UPSTREAM_RATE_SCALE: 100 },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;

  return created.app;
}

function browser(instance: NestFastifyApplication) {
  const jar = new Map<string, string>();

  return async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown) => {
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
}

type Call = ReturnType<typeof browser>;

async function account(instance: NestFastifyApplication, { withKey = true } = {}): Promise<Call> {
  counter += 1;
  const person = { username: `importer${counter}`, email: `importer${counter}@example.test` };
  const call = browser(instance);

  await call("POST", "/auth/sign-up/email", {
    name: person.username,
    ...person,
    password: "correct horse battery",
    adultConfirmed: true,
    callbackURL: `${WEB}/login?verified=1`,
  });
  const link = new URL(mail.linkTo(person.email));

  await call("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`);

  if (withKey) {
    expect((await call("POST", "/credentials/danbooru", { ...KEY, save: true })).statusCode).toBe(200);
  }

  return call;
}

async function sql<T extends z.ZodType>(schema: T, text: string, params: unknown[] = []): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

const status = async (call: Call) => {
  const response = await call("GET", "/history");

  expect(response.statusCode).toBe(200);

  return z.object({ items: z.array(historyStatusSchema) }).parse(response.json()).items.find((item) => item.source === "danbooru");
};

const importer = () => {
  if (!app) {
    throw new Error("boot first");
  }

  return app.get(HistoryImporter);
};

/** Steps every due import until nothing is due, moving the clock past each wait instead of sleeping. */
async function runToEnd(from = new Date()): Promise<Date> {
  let now = from;

  for (let round = 0; round < 30; round++) {
    // oxlint-disable-next-line no-await-in-loop
    if ((await importer().runDue(now)) === 0) {
      return now;
    }

    now = new Date(now.getTime() + 60_000);
  }

  throw new Error("the import never finished");
}

const imported = (accountName: string) =>
  sql(
    z.object({ post_id: z.string(), kind: z.string(), value: z.number(), origin: z.string() }),
    `select post_id, kind, value, origin from post_actions a join "user" u on u.id = a.account_id where u.username = $1 order by post_id, kind`,
    [accountName]
  );

const favoritesOf = (accountName: string) =>
  sql(
    z.object({ post_id: z.string() }),
    `select i.post_id from collection_items i join collections c on c.id = i.collection_id join "user" u on u.id = c.user_id
     where u.username = $1 and c.kind = 'favorites' order by i.post_id`,
    [accountName]
  ).then((rows) => rows.map((row) => row.post_id));

describe("history import", () => {
  it("brings in favorites and both kinds of votes with the saved key, and files favorites in Favorites", async () => {
    const instance = await boot();
    const call = await account(instance);
    const started = await call("POST", "/history/danbooru");

    expect(started.statusCode).toBe(200);
    expect(historyStatusSchema.parse(started.json())).toMatchObject({ state: "running", kinds: ["favorites", "upVotes", "downVotes"] });

    await runToEnd();

    expect(await status(call)).toMatchObject({ state: "done", total: 4, error: null });
    expect(await imported(`importer${counter}`)).toEqual([
      { post_id: `danbooru:${DOWN}`, kind: "vote", value: -1, origin: "import" },
      { post_id: `danbooru:${UP}`, kind: "vote", value: 1, origin: "import" },
      { post_id: `danbooru:${FAV_B}`, kind: "favorite", value: 1, origin: "import" },
      { post_id: `danbooru:${FAV_A}`, kind: "favorite", value: 1, origin: "import" },
    ]);
    expect(await favoritesOf(`importer${counter}`)).toEqual([`danbooru:${FAV_B}`, `danbooru:${FAV_A}`]);
    expect(upstream.writes).toEqual([]);
  });

  it("asks for the next page at half the Source's refill rate, never on a fixed beat", async () => {
    const instance = await boot();
    const call = await account(instance);

    await call("POST", "/history/danbooru");

    const bucket = instance.get<SourceRegistry>(SOURCE_REGISTRY).bucket("danbooru");
    const average = 1000 / (bucket.refillPerSecond * IMPORT_SHARE);
    const now = new Date();

    await importer().runDue(now);

    const [row] = await sql(z.object({ next: z.date() }), "select next_run_at as next from history_imports where state = 'running'");
    const waited = (row?.next.getTime() ?? 0) - now.getTime();

    expect(waited).toBeGreaterThanOrEqual(Math.floor(average * (1 - JITTER)));
    expect(waited).toBeLessThanOrEqual(Math.ceil(average * (1 + JITTER)));
  });

  it("waits as long as the Source asks when it says slow down, then carries on from the same page", async () => {
    const instance = await boot();
    const call = await account(instance);

    await call("POST", "/history/danbooru");
    upstream.fail({ status: 429, headers: { "retry-after": "1" } });

    const now = new Date();

    await importer().runDue(now);

    const waiting = await status(call);

    expect(waiting?.state).toBe("waiting");
    expect(waiting?.error).toBe("upstream_rate_limited");
    expect(new Date(waiting?.resumeAt ?? 0).getTime() - now.getTime()).toBeGreaterThanOrEqual(1000);

    // The client also keeps its own cooldown on real time, so let it pass before the import tries again.
    await new Promise((resolve) => {
      setTimeout(resolve, 1100);
    });
    await runToEnd(new Date(now.getTime() + 5000));

    expect(await status(call)).toMatchObject({ state: "done", total: 4, error: null });
  });

  it("removes on the next pass what was removed on the Source, and leaves what was done here", async () => {
    const instance = await boot();
    const call = await account(instance);
    const name = `importer${counter}`;

    await call("POST", "/history/danbooru");
    const finished = await runToEnd();

    upstream.setHistory({ favorites: [FAV_B], votes: { [UP]: 1 } });
    // Keep in sync reads the Source again once the last pass is six hours old.
    await runToEnd(new Date(finished.getTime() + 7 * 60 * 60 * 1000));

    expect((await imported(name)).map((row) => row.post_id)).toEqual([`danbooru:${UP}`, `danbooru:${FAV_B}`]);
    expect(await favoritesOf(name)).toEqual([`danbooru:${FAV_B}`]);
    expect((await status(call))?.total).toBe(2);
  });

  it("moves a tag across what it teaches when the Source changes how it rates the Posts", async () => {
    const instance = await boot();
    const call = await account(instance);
    const ids = Array.from({ length: 5 }, () =>
      upstream.addPost({ tags: "learned_by_import scenery", score: 50 })
    );

    upstream.setHistory({ favorites: ids, votes: {} });
    await call("POST", "/history/danbooru");
    await runToEnd();

    const liked = tasteProfileSchema.parse((await call("GET", "/taste?source=danbooru")).json());

    expect(liked.likes.map((tag) => tag.name)).toContain("learned_by_import");
    expect(liked.dislikes.map((tag) => tag.name)).not.toContain("learned_by_import");

    // The same Posts are down Votes on the Source now, so the next pass reads them as what to avoid.
    const downVotes: Record<number, 1 | -1> = {};

    for (const id of ids) {
      downVotes[id] = -1;
    }

    upstream.setHistory({ favorites: [], votes: downVotes });
    expect((await call("POST", "/history/danbooru")).statusCode).toBe(200);
    await runToEnd();

    const disliked = tasteProfileSchema.parse((await call("GET", "/taste?source=danbooru")).json());

    expect(disliked.dislikes.map((tag) => tag.name)).toContain("learned_by_import");
    expect(disliked.likes.map((tag) => tag.name)).not.toContain("learned_by_import");
  });

  it("forgetting the saved key removes what it imported, and setting it up again brings the Source's current history", async () => {
    const instance = await boot();
    const call = await account(instance);
    const name = `importer${counter}`;

    await call("POST", "/history/danbooru");
    await runToEnd();
    expect((await imported(name)).length).toBe(4);

    expect((await call("DELETE", "/credentials/danbooru")).statusCode).toBe(204);

    expect(await imported(name)).toEqual([]);
    expect(await favoritesOf(name)).toEqual([]);
    expect(await status(call)).toMatchObject({ state: "idle", total: null });

    upstream.setHistory({ favorites: [FAV_A], votes: { [DOWN]: -1 } });
    expect((await call("POST", "/credentials/danbooru", { ...KEY, save: true })).statusCode).toBe(200);
    expect((await call("POST", "/history/danbooru")).statusCode).toBe(200);
    await runToEnd();

    expect((await imported(name)).map((row) => row.post_id)).toEqual([`danbooru:${DOWN}`, `danbooru:${FAV_A}`]);
    expect(await favoritesOf(name)).toEqual([`danbooru:${FAV_A}`]);
    expect(await status(call)).toMatchObject({ state: "done", total: 2 });
  });

  it("forgetting only the session key leaves the import alone", async () => {
    const instance = await boot();
    const call = await account(instance);
    const name = `importer${counter}`;

    await call("POST", "/history/danbooru");
    await runToEnd();
    await call("DELETE", "/credentials/danbooru?storage=session");

    expect((await imported(name)).length).toBe(4);
    expect((await status(call))?.state).toBe("done");
  });

  it("keeps what the Account did here when its imported history is removed", async () => {
    const instance = await boot();
    const call = await account(instance);
    const name = `importer${counter}`;

    expect((await call("PUT", `/collections/favorites/items/danbooru:${FAV_A}`)).statusCode).toBe(200);
    await call("POST", "/history/danbooru");
    await runToEnd();
    await call("DELETE", "/credentials/danbooru");

    expect((await imported(name)).map(({ post_id, kind, origin }) => ({ post_id, kind, origin }))).toEqual([
      { post_id: `danbooru:${FAV_A}`, kind: "favorite", origin: "local" },
      { post_id: `danbooru:${FAV_A}`, kind: "vote", origin: "local" },
    ]);
    expect(await favoritesOf(name)).toEqual([`danbooru:${FAV_A}`]);
  });

  it("cancelling removes what the import brought in and keeps the key", async () => {
    const instance = await boot();
    const call = await account(instance);
    const name = `importer${counter}`;

    await call("POST", "/history/danbooru");
    await runToEnd();

    const cancelled = await call("DELETE", "/history/danbooru");

    expect(historyStatusSchema.parse(cancelled.json()).state).toBe("idle");
    expect(await imported(name)).toEqual([]);
    expect(await favoritesOf(name)).toEqual([]);
    const sources = sourceListSchema.parse((await call("GET", "/sources")).json());

    expect(sources.items.find((item) => item.id === "danbooru")?.credential).toMatchObject({ storage: "saved" });
  });

  it("starting twice keeps the one import going", async () => {
    const instance = await boot();
    const call = await account(instance);

    await call("POST", "/history/danbooru");
    await importer().runDue(new Date());
    await call("POST", "/history/danbooru");

    expect((await status(call))?.read).toBeGreaterThan(0);
  });

  it("needs a key saved on the Account, and a Source that shares history", async () => {
    const instance = await boot();
    const call = await account(instance, { withKey: false });

    expect((await call("POST", "/history/danbooru")).json()).toMatchObject({ code: "credentials_required" });
    expect((await call("POST", "/history/gelbooru")).json()).toMatchObject({ code: "credentials_unsupported" });
    expect((await browser(instance)("GET", "/history")).statusCode).toBe(401);
  });

  it("stops with the reason when the saved key is gone by other means", async () => {
    const instance = await boot();
    const call = await account(instance);

    await call("POST", "/history/danbooru");
    // The key goes some way other than the person forgetting it (a key that can no longer be read, say).
    await sql(z.unknown(), "delete from credentials");
    await runToEnd();

    expect(await status(call)).toMatchObject({ state: "failed", error: "credentials_required" });
  });
});
