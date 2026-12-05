import "reflect-metadata";

import { randomBytes } from "node:crypto";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import {
  collectionItemPageSchema,
  collectionItemSchema,
  commentListSchema,
  sourceListSchema,
  credentialStatusSchema,
  postActionsMapSchema,
  postDetailSchema,
  postPageSchema,
  syncSchema,
} from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { FAKE_DANBOORU_KEY, type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Env } from "../config/env";
import { CredentialVault } from "../credentials/credential-vault";
import { SavedCredentials } from "../credentials/saved-credentials";
import { SecretBox } from "../credentials/secret-box";
import type { MemoryWritebackQueue } from "./writeback-queue";

const WEB = "http://localhost:5173";
const POST = "danbooru:12607104";
const OTHER_POST = "danbooru:12607103";
const MASTER = randomBytes(32).toString("base64");

let database: TestDatabase;
let upstream: FakeDanbooru;
let safebooru: FakeBooru;
let app: NestFastifyApplication | undefined;
let mail: MailBox;
let queue: MemoryWritebackQueue;
let counter = 0;

const upstreamReads = (needle: string) => upstream.requests.filter((path) => path.includes(needle)).length;

beforeAll(async () => {
  database = await createTestDatabase();
  upstream = await startFakeDanbooru();
  safebooru = await startFakeBooru("safebooru");
});

afterAll(async () => {
  await upstream.close();
  await safebooru.close();
  await database.drop();
});

beforeEach(() => {
  upstream.reset();
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function boot(overrides: Partial<Env> = {}) {
  const created = await createTestApp(
    {
      DANBOORU_BASE_URL: upstream.url,
      SAFEBOORU_BASE_URL: safebooru.url,
      CREDENTIAL_MASTER_KEY: MASTER,
      UPSTREAM_RATE_SCALE: 100,
      ...overrides,
    },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;
  queue = created.queue;

  return created.app;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function browser(instance: NestFastifyApplication) {
  const jar = new Map<string, string>();

  const call = async (method: Method, url: string, body?: unknown, origin: string | null = WEB) => {
    const response = await instance.inject({
      method,
      url,
      headers: {
        ...(origin ? { origin } : {}),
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

type Web = ReturnType<typeof browser> & { id: string };

async function rowsOf<T extends z.ZodType>(schema: T, text: string, params: unknown[] = []): Promise<z.infer<T>[]> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(schema).parse((await pool.query(text, params)).rows);
  } finally {
    await pool.end();
  }
}

const run = (text: string, params: unknown[] = []) => rowsOf(z.unknown(), text, params).then(() => undefined);

/** The keys a visitor holds, as the Source list shows them. */
const connectedOf = (response: { json(): unknown }) => {
  const list = sourceListSchema.parse(response.json());

  return {
    items: list.items.flatMap((item) => (item.credential ? [item.credential] : [])),
    savingEnabled: list.savingEnabled,
  };
};

const only = <T>(rows: T[]): T => {
  const [row] = rows;

  if (row === undefined) {
    throw new Error("expected a row");
  }

  return row;
};

const sealed = z.object({
  ciphertext: z.instanceof(Buffer),
  key_version: z.number(),
  user_label: z.string(),
  account_id: z.string(),
});

async function account(instance: NestFastifyApplication): Promise<Web> {
  counter += 1;
  const person = { username: `writer${counter}`, email: `writer${counter}@example.test` };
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
  await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });

  const { id } = only(
    await rowsOf(z.object({ id: z.string() }), 'select id from "user" where username = $1', [person.username])
  );

  return { ...web, id };
}

const KEY = { user: FAKE_DANBOORU_KEY.user, key: FAKE_DANBOORU_KEY.secret };

const saveKey = async (web: Web) => {
  const response = await web.call("POST", "/credentials/danbooru", { ...KEY, save: true });

  expect(response.statusCode).toBe(200);

  return response;
};

const favoriteWrites = () => upstream.writes.filter((write) => write.path.includes("favorites"));

const favorite = async (web: Web, postId = POST) => {
  const response = await web.call("PUT", `/collections/favorites/items/${postId}`);

  expect(response.statusCode).toBe(200);

  return collectionItemSchema.parse(response.json());
};

const syncOf = async (web: Web, postId = POST) =>
  postActionsMapSchema.parse((await web.call("GET", `/post-actions?postIds=${postId}`)).json()).actions[postId];

describe("saved Credentials", () => {
  it("need an Account, a master key and a key the Source accepts", async () => {
    const instance = await boot();
    const anonymous = browser(instance);
    const web = await account(instance);

    expect((await anonymous.call("POST", "/credentials/danbooru", { ...KEY, save: true })).statusCode).toBe(401);
    expect((await web.call("POST", "/credentials/danbooru", { user: "x", key: "wrong", save: true })).statusCode).toBe(403);
    expect(connectedOf(await web.call("GET", "/sources"))).toMatchObject({ items: [], savingEnabled: true });

    await instance.close();
    const keyless = await boot({ CREDENTIAL_MASTER_KEY: undefined });
    const other = await account(keyless);
    const refused = await other.call("POST", "/credentials/danbooru", { ...KEY, save: true });

    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ code: "saving_unavailable" });
    expect(connectedOf(await other.call("GET", "/sources")).savingEnabled).toBe(false);
  });

  it("are listed without the key, kept encrypted, and forgotten on request", async () => {
    const instance = await boot();
    const web = await account(instance);
    const saved = credentialStatusSchema.parse((await saveKey(web)).json());

    expect(saved).toMatchObject({ source: "danbooru", user: KEY.user, storage: "saved", expiresAt: null });

    const listed = (await web.call("GET", "/sources")).body;

    expect(listed).not.toContain(KEY.key);

    const rows = await rowsOf(sealed, "select ciphertext, key_version, user_label, account_id from credentials");

    expect(rows).toHaveLength(1);
    expect(only(rows).ciphertext.toString("utf8")).not.toContain(KEY.key);
    expect(only(rows)).toMatchObject({ key_version: 1, user_label: KEY.user });

    expect((await web.call("DELETE", "/credentials/danbooru?storage=session")).statusCode).toBe(204);
    expect(connectedOf(await web.call("GET", "/sources")).items).toHaveLength(1);
    expect((await web.call("DELETE", "/credentials/danbooru")).statusCode).toBe(204);
    expect(connectedOf(await web.call("GET", "/sources")).items).toHaveLength(0);
  });

  it("resolve in the order session key, saved key, then nothing; never the server key for a write", async () => {
    const instance = await boot();
    const vault = instance.get(CredentialVault);
    const saved = instance.get(SavedCredentials);
    const web = await account(instance);
    const id = web.id;

    await saveKey(web);

    const savedKey = { kind: "danbooru", login: KEY.user, apiKey: KEY.key } as const;
    const sessionKey = { kind: "danbooru", login: "session-user", apiKey: "session-key" } as const;

    expect(await vault.credentialFor(id, null, "danbooru")).toEqual(savedKey);
    expect(await vault.credentialFor(id, null, "e621")).toBeNull();

    const { sessionId } = await vault.connect(null, "danbooru", "session-user", sessionKey);

    expect(await vault.credentialFor(id, sessionId, "danbooru")).toEqual(sessionKey);
    expect(await vault.credentialFor(null, sessionId, "danbooru")).toEqual(sessionKey);
    expect(await vault.scopeFor({ account: { id, username: "x", email: "x@example.test" }, credentialSession: sessionId, signedInAt: null }, "danbooru")).toMatchObject({
      context: { credential: sessionKey },
    });

    await vault.disconnect(sessionId, "danbooru");
    expect(await vault.credentialFor(id, sessionId, "danbooru")).toEqual(savedKey);

    await saved.forgetAccount(id);
    expect(await vault.credentialFor(id, null, "danbooru")).toBeNull();
  });

  it("cannot be opened after tampering or when moved to another Account, and rotate to a new master key", async () => {
    const instance = await boot();
    const saved = instance.get(SavedCredentials);
    const web = await account(instance);
    const thief = await account(instance);
    const owner = web.id;

    await saveKey(web);
    expect((await saved.use(owner, "danbooru"))?.credential).toMatchObject({ apiKey: KEY.key });

    await run("update credentials set account_id = $1", [thief.id]);
    expect(await saved.use(thief.id, "danbooru")).toBeNull();
    await run("update credentials set account_id = $1", [owner]);

    await run("update credentials set ciphertext = set_byte(ciphertext, 0, get_byte(ciphertext, 0) # 1)");
    expect(await saved.use(owner, "danbooru")).toBeNull();
    await run("delete from credentials");
    await saveKey(web);

    const db = saved.db;
    const next = new SavedCredentials(
      db,
      SecretBox.fromEnv({
        CREDENTIAL_MASTER_KEY: randomBytes(32).toString("base64"),
        CREDENTIAL_MASTER_KEY_VERSION: 2,
        CREDENTIAL_PREVIOUS_KEYS: [`1:${MASTER}`],
      })
    );

    expect(await next.rotate()).toEqual({ rotated: 1, unreadable: 0 });
    expect(only(await rowsOf(sealed, "select ciphertext, key_version, user_label, account_id from credentials")).key_version).toBe(2);
    expect((await next.use(owner, "danbooru"))?.credential).toMatchObject({ apiKey: KEY.key });
    expect(await next.rotate()).toEqual({ rotated: 0, unreadable: 0 });

    const withoutOld = new SavedCredentials(
      db,
      SecretBox.fromEnv({
        CREDENTIAL_MASTER_KEY: randomBytes(32).toString("base64"),
        CREDENTIAL_MASTER_KEY_VERSION: 3,
        CREDENTIAL_PREVIOUS_KEYS: [],
      })
    );

    expect(await withoutOld.rotate()).toEqual({ rotated: 0, unreadable: 1 });
  });

  it("are deleted with their Account", async () => {
    const instance = await boot();
    const web = await account(instance);

    await saveKey(web);

    await run('delete from "user" where id = $1', [web.id]);
    expect(await rowsOf(sealed, "select ciphertext, key_version, user_label, account_id from credentials where account_id = $1", [web.id])).toEqual([]);
  });
});

const card = async (web: Web) => {
  const page = postPageSchema.parse((await web.call("GET", "/posts?source=danbooru&limit=100")).json());

  return page.items.find((item) => item.id === POST);
};

describe("GET /posts for an Account", () => {
  it("puts the Account's heart and Vote on each card, and nothing for a visitor", async () => {
    const instance = await boot();
    const web = await account(instance);

    expect((await card(web))?.mine).toEqual({ favorite: false, vote: 0 });

    await favorite(web);
    expect((await card(web))?.mine).toEqual({ favorite: true, vote: 1 });
    await saveKey(web);
    expect((await web.call("PUT", `/posts/${POST}/vote`, { value: -1 })).statusCode).toBe(200);
    expect((await card(web))?.mine).toEqual({ favorite: true, vote: -1 });

    const anonymous = postPageSchema.parse(
      (await instance.inject({ method: "GET", url: "/posts?source=danbooru&limit=100" })).json()
    );

    expect(anonymous.items.every((item) => item.mine === null)).toBe(true);
  });

  it("sends the tile's slice of a Post, not the detail view's", async () => {
    const web = await account(await boot());
    const item = await card(web);

    expect(Object.keys(item?.renditions ?? {}).toSorted()).toEqual(["animated", "placeholder", "poster", "thumb"]);
    expect(item).not.toHaveProperty("pageUrl");
    expect(item).not.toHaveProperty("createdAt");
    expect(item).not.toHaveProperty("tags");
    expect(item).toHaveProperty("artist");
    expect(item?.tagNames).toBeNull();
  });
});

describe("GET /posts/:id/detail for an Account", () => {
  it("carries the Favorite with its sync state and the Collections holding the Post", async () => {
    const web = await account(await boot());
    const before = postDetailSchema.parse((await web.call("GET", `/posts/${POST}/detail`)).json());

    expect(before.mine).toEqual({ actions: { favorite: null, vote: null }, collectionIds: [] });

    const item = await favorite(web);
    const after = postDetailSchema.parse((await web.call("GET", `/posts/${POST}/detail`)).json());

    expect(after.mine?.actions.favorite).toEqual({ on: true, sync: item.sync });
    expect(after.mine?.collectionIds).toHaveLength(1);
  });
});

describe("Favorites write-back", () => {
  it("are saved locally, then pushed with the saved key and marked synced", async () => {
    const instance = await boot();
    const web = await account(instance);

    await saveKey(web);

    const item = await favorite(web);

    expect(item.sync).toEqual({ state: "pending", reason: null });
    expect(queue.pending.map((job) => job.kind).toSorted()).toEqual(["favorite", "vote"]);
    expect(JSON.stringify(queue.pending)).not.toContain(KEY.key);
    expect(Object.keys(queue.pending[0] ?? {}).toSorted()).toEqual(["accountId", "credentialSession", "kind", "postId"]);

    await queue.drain();

    const [write] = favoriteWrites();

    expect(write).toMatchObject({ method: "POST", path: "/favorites.json", form: { post_id: "12607104" } });
    expect(write?.authorization).toBe(`Basic ${Buffer.from(`${KEY.user}:${KEY.key}`).toString("base64")}`);
    expect(write?.userAgent).toBe("Unibooru-test");
    expect(upstream.state.favorites).toEqual([12607104]);

    const page = collectionItemPageSchema.parse((await web.call("GET", "/collections/favorites/items")).json());

    expect(page.items[0]?.sync).toEqual({ state: "synced", reason: null });
    expect((await syncOf(web))?.favorite).toEqual({ on: true, sync: { state: "synced", reason: null } });
  });

  it("upvote the Post too, replace a down Vote, and leave an upvote alone", async () => {
    const web = await account(await boot());

    expect((await web.call("PUT", `/posts/${POST}/vote`, { value: -1 })).statusCode).toBe(200);
    await favorite(web);
    expect((await syncOf(web))?.vote?.value).toBe(1);
    expect((await card(web))?.mine).toEqual({ favorite: true, vote: 1 });

    expect((await web.call("DELETE", `/collections/favorites/items/${POST}`)).statusCode).toBe(204);
    expect((await syncOf(web))?.vote?.value).toBe(1);
  });

  it("drop the cached Post once the Source has them, so the next read sees the new count", async () => {
    const web = await account(await boot());

    await saveKey(web);


    await web.call("GET", `/posts/${POST}`);
    await web.call("GET", `/posts/${POST}`);
    expect(upstreamReads("/posts/12607104.json")).toBe(1);

    await favorite(web);
    await queue.drain();
    await web.call("GET", `/posts/${POST}`);

    expect(upstreamReads("/posts/12607104.json")).toBe(2);
  });

  it("stay local with needs_credentials until a key is saved, then sync", async () => {
    const web = await account(await boot());
    const item = await favorite(web);

    expect(item.sync).toEqual({ state: "needs_credentials", reason: "credentials_required" });
    expect(queue.pending).toHaveLength(0);
    expect(upstream.writes).toHaveLength(0);

    const page = collectionItemPageSchema.parse((await web.call("GET", "/collections/favorites/items")).json());

    expect(page.items).toHaveLength(1);

    await saveKey(web);
    expect((await syncOf(web))?.favorite?.sync.state).toBe("pending");
    await queue.drain();
    expect((await syncOf(web))?.favorite?.sync.state).toBe("synced");
    expect(upstream.state.favorites).toEqual([12607104]);
  });

  it("push through a session key too, while it lives", async () => {
    const web = await account(await boot());

    expect((await web.call("POST", "/credentials/danbooru", KEY)).statusCode).toBe(200);
    expect((await favorite(web)).sync?.state).toBe("pending");
    await queue.drain();
    expect(upstream.state.favorites).toEqual([12607104]);
  });

  it("retry with backoff on a throttle or outage and end synced, pushing the same state once it lands", async () => {
    const web = await account(await boot());

    await saveKey(web);
    await favorite(web);
    upstream.failWrites({ status: 503 }, 2);
    await queue.drain();

    expect(favoriteWrites().map((write) => write.path)).toEqual(["/favorites.json", "/favorites.json", "/favorites.json"]);
    expect(upstream.state.favorites).toEqual([12607104]);
    expect((await syncOf(web))?.favorite?.sync.state).toBe("synced");
  });

  it("converge when an earlier attempt landed but its answer was lost", async () => {
    const web = await account(await boot());

    await saveKey(web);
    await favorite(web);

    // The Source already has it, as after a push whose reply never came back.
    await fetch(`${upstream.url}/favorites.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${KEY.user}:${KEY.key}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "post_id=12607104",
    });
    await queue.drain();

    expect(upstream.state.favorites).toEqual([12607104]);
    expect((await syncOf(web))?.favorite?.sync).toEqual({ state: "synced", reason: null });
  });

  it("dead-letter after the last attempt, show failed with the reason, and sync after a retry", async () => {
    const web = await account(await boot());

    await saveKey(web);
    await favorite(web);
    upstream.failWrites({ status: 503 }, 99);
    await queue.drain();

    expect(favoriteWrites()).toHaveLength(3);
    expect(queue.deadLetters.filter((job) => job.kind === "favorite")).toHaveLength(1);
    expect((await syncOf(web))?.favorite?.sync).toEqual({ state: "failed", reason: "upstream_unavailable" });

    const items = collectionItemPageSchema.parse((await web.call("GET", "/collections/favorites/items")).json());

    expect(items.items[0]?.sync?.state).toBe("failed");

    upstream.failWrites({ status: 503 }, 0);
    const retried = await web.call("POST", `/posts/${POST}/sync/retry`);

    expect(retried.json()).toEqual({ postId: POST, retried: 2 });
    expect((await syncOf(web))?.favorite?.sync.state).toBe("pending");
    await queue.drain();
    expect((await syncOf(web))?.favorite?.sync.state).toBe("synced");
    expect(upstream.state.favorites).toEqual([12607104]);
  });

  it("fail at once, without retries, when the Source refuses the key", async () => {
    const instance = await boot();
    const web = await account(instance);
    const saved = instance.get(SavedCredentials);
    await favorite(web);
    // The key was revoked at the Source after it was saved.
    await saved.save(web.id, "danbooru", "e2e-user", { kind: "danbooru", login: "e2e-user", apiKey: "revoked" });
    expect((await web.call("POST", `/posts/${POST}/sync/retry`)).json()).toEqual({ postId: POST, retried: 2 });
    await queue.drain();

    expect(favoriteWrites()).toHaveLength(1);
    expect((await syncOf(web))?.favorite?.sync).toEqual({ state: "failed", reason: "forbidden" });
  });

  it("remove the Favorite from the Source when it is removed here", async () => {
    const web = await account(await boot());

    await saveKey(web);
    await favorite(web);
    await queue.drain();
    expect((await web.call("DELETE", `/collections/favorites/items/${POST}`)).statusCode).toBe(204);
    expect((await syncOf(web))?.favorite).toEqual({ on: false, sync: { state: "pending", reason: null } });
    await queue.drain();

    expect(upstream.writes.at(-1)).toMatchObject({ method: "DELETE", path: "/favorites/12607104.json" });
    expect(upstream.state.favorites).toEqual([]);
    expect((await syncOf(web))?.favorite).toEqual({ on: false, sync: { state: "synced", reason: null } });
  });

  it("say unsupported, with the reason, for a Source that has no write path", async () => {
    const web = await account(await boot());
    const id = `safebooru:5000`;
    const item = await favorite(web, id);

    expect(syncSchema.parse(item.sync)).toEqual({ state: "unsupported", reason: "unsupported_capability" });
    expect(queue.pending).toHaveLength(0);
    expect(collectionItemPageSchema.parse((await web.call("GET", "/collections/favorites/items")).json()).items).toHaveLength(1);
  });

  it("never reach another Account's keys, actions or jobs", async () => {
    const instance = await boot();
    const owner = await account(instance);
    const stranger = await account(instance);

    await saveKey(owner);
    await favorite(owner);
    await queue.drain();

    expect((await favorite(stranger)).sync?.state).toBe("needs_credentials");
    expect(await syncOf(stranger, POST)).toMatchObject({ favorite: { sync: { state: "needs_credentials" } } });
    expect(
      postActionsMapSchema.parse((await stranger.call("GET", `/post-actions?postIds=${OTHER_POST}`)).json()).actions
    ).toEqual({});
    expect(connectedOf(await stranger.call("GET", "/sources")).items).toEqual([]);
    expect((await browser(instance).call("GET", `/post-actions?postIds=${POST}`)).json()).toEqual({ actions: {} });
    expect((await stranger.call("POST", `/posts/${OTHER_POST}/sync/retry`)).statusCode).toBe(404);
    expect(favoriteWrites()).toHaveLength(1);
  });
});

describe("Votes", () => {
  it("are saved locally, pushed once as the last wanted value, and clearable", async () => {
    const web = await account(await boot());

    await saveKey(web);

    for (const value of [1, -1]) {
      const response = await web.call("PUT", `/posts/${POST}/vote`, { value });

      expect(syncSchema.parse(response.json())).toEqual({ state: "pending", reason: null });
    }

    expect((await syncOf(web))?.vote).toEqual({ value: -1, sync: { state: "pending", reason: null } });
    await queue.drain();

    // Two jobs ran, both converge on -1: no net change after the first, a no-op for the second.
    expect(upstream.state.votes).toEqual({ "12607104": -1 });
    expect((await syncOf(web))?.vote).toEqual({ value: -1, sync: { state: "synced", reason: null } });

    await web.call("PUT", `/posts/${POST}/vote`, { value: 0 });
    await queue.drain();
    expect(upstream.state.votes).toEqual({});
    expect((await syncOf(web))?.vote?.value).toBe(0);
    expect((await web.call("PUT", `/posts/${POST}/vote`, { value: 2 })).statusCode).toBe(400);
  });

  it("need a key, and are unsupported where the Source lacks them", async () => {
    const web = await account(await boot());

    expect(
      syncSchema.parse((await web.call("PUT", `/posts/${POST}/vote`, { value: 1 })).json()).state
    ).toBe("needs_credentials");
    expect(
      syncSchema.parse((await web.call("PUT", "/posts/safebooru:5000/vote", { value: 1 })).json())
    ).toEqual({ state: "unsupported", reason: "unsupported_capability" });
  });
});

describe("Votes without an Account", () => {
  it("go straight to the Source with the visitor's own key, and are not stored", async () => {
    const instance = await boot();
    const visitor = browser(instance);

    expect((await visitor.call("PUT", `/posts/${POST}/vote`, { value: 1 })).statusCode).toBe(428);

    expect((await visitor.call("POST", "/credentials/danbooru", { ...KEY, save: false })).statusCode).toBe(200);
    expect(syncSchema.parse((await visitor.call("PUT", `/posts/${POST}/vote`, { value: 1 })).json())).toEqual({
      state: "synced",
      reason: null,
    });
    expect(upstream.state.votes).toEqual({ "12607104": 1 });
    expect((await visitor.call("GET", `/post-actions?postIds=${POST}`)).json()).toEqual({ actions: {} });
  });
});

describe("Comments", () => {
  it("are read as the Source shows them", async () => {
    const web = await account(await boot());
    const list = commentListSchema.parse((await web.call("GET", `/posts/${POST}/comments`)).json());

    expect(list.items).toEqual([
      { id: "1", author: "first_commenter", score: 3, createdAt: "2026-01-02T10:00:00.000Z", body: "Lovely colors." },
    ]);
    expect(upstream.requests.some((path) => path.includes("/comments.json?"))).toBe(true);
  });

  it("come from the cache on a repeat, and a new comment drops the writer's copy", async () => {
    const web = await account(await boot());

    await web.call("GET", `/posts/${POST}/comments`);
    await web.call("GET", `/posts/${POST}/comments`);
    expect(upstreamReads("/comments.json?")).toBe(1);

    await saveKey(web);
    const own = async () => commentListSchema.parse((await web.call("GET", `/posts/${POST}/comments`)).json()).items;

    await own();
    await own();
    expect(upstreamReads("/comments.json?")).toBe(2);

    await web.call("POST", `/posts/${POST}/comments`, { body: "fresh one" });

    expect((await own()).map((comment) => comment.body)).toContain("fresh one");
    expect(upstreamReads("/comments.json?")).toBe(3);
  });

  it("are posted straight to the Source with the writer's key, and its refusal reaches the caller", async () => {
    const web = await account(await boot());

    expect((await web.call("POST", `/posts/${POST}/comments`, { body: "hi" })).json()).toMatchObject({ code: "credentials_required" });
    await saveKey(web);
    expect((await web.call("POST", `/posts/${POST}/comments`, { body: "hi" }, null)).statusCode).toBe(403);

    const sent = await web.call("POST", `/posts/${POST}/comments`, { body: "nice composition" });

    expect(sent.statusCode).toBe(204);
    expect(upstream.writes.at(-1)).toMatchObject({
      method: "POST",
      path: "/comments.json",
      form: { "comment[post_id]": "12607104", "comment[body]": "nice composition" },
    });
    expect(commentListSchema.parse((await web.call("GET", `/posts/${POST}/comments`)).json()).items.at(-1)).toMatchObject({
      body: "nice composition",
      author: KEY.user,
    });

    const refused = await web.call("POST", `/posts/${POST}/comments`, { body: "buy spam" });

    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ code: "upstream_rejected" });
    expect((await web.call("POST", `/posts/${POST}/comments`, { body: "  " })).statusCode).toBe(400);
  });

  it("report a Source that takes none", async () => {
    const web = await account(await boot());
    const response = await web.call("POST", "/posts/safebooru:5000/comments", { body: "hello" });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "unsupported_capability" });
  });
});
