import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { forYouPageSchema, postPageSchema, tasteProfileSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";

const WEB = "http://localhost:5173";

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

afterEach(async () => {
  await app?.close();
  app = undefined;
  upstream.reset();
});

async function boot() {
  const created = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, UPSTREAM_RATE_SCALE: 100 },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;

  return created.app;
}

function browser(instance: NestFastifyApplication) {
  const jar = new Map<string, string>();

  return async (method: "GET" | "PUT" | "POST", url: string, body?: unknown) => {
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

async function signedIn(instance: NestFastifyApplication) {
  counter += 1;
  const person = { username: `taster${counter}`, email: `taster${counter}@example.test` };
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
  await call("POST", "/preferences/safe-mode/disable", { confirmAdult: true });

  return call;
}

async function count(text: string, params: unknown[] = []): Promise<number> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.object({ n: z.coerce.number() }).parse((await pool.query(text, params)).rows[0]).n;
  } finally {
    await pool.end();
  }
}

async function storedTags() {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(z.object({ tags: z.array(z.object({ name: z.string(), category: z.string() })) })).parse(
      (await pool.query("select tags from post_actions where tags is not null")).rows
    );
  } finally {
    await pool.end();
  }
}

type Call = ReturnType<typeof browser>;

/**
 * The fake Source holds a dozen Posts, so some random draws of tags find almost nothing. A real Source never does.
 * This asks with a few seeds and returns the first one that finds enough to page through.
 */
async function enough(call: Call, limit: number, minimum = 3) {
  let last = { seed: "a", page: forYouPageSchema.parse((await call("GET", `/for-you?limit=${limit}&seed=a`)).json()) };

  for (const seed of ["a", "b", "c", "d", "e", "f"]) {
    last = { seed, page: forYouPageSchema.parse((await call("GET", `/for-you?limit=${limit}&seed=${seed}`)).json()) };

    if (last.page.items.length >= minimum) {
      return last;
    }
  }

  return last;
}

describe("For You", () => {
  it("is for Accounts only", async () => {
    const instance = await boot();

    expect((await instance.inject({ method: "GET", url: "/for-you" })).statusCode).toBe(401);
    expect((await instance.inject({ method: "GET", url: "/taste" })).statusCode).toBe(401);
  });

  it("waits for enough Favorites, then ranks unseen Posts by what was liked and says why", async () => {
    const instance = await boot();
    const call = await signedIn(instance);

    const before = forYouPageSchema.parse((await call("GET", "/for-you")).json());

    expect(before).toMatchObject({ ready: false, items: [], nextCursor: null });

    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());
    const liked = everything.items.filter((post) => post.tags.some((tag) => tag.name === "outdoors")).slice(0, 5);

    expect(liked).toHaveLength(5);

    for (const post of liked) {
      expect((await call("PUT", `/collections/favorites/items/${post.id}`)).statusCode).toBe(200);
    }

    const stored = await storedTags();

    expect(stored).toHaveLength(5);

    const profile = tasteProfileSchema.parse((await call("GET", "/taste")).json());

    expect(profile.ready).toBe(true);
    expect(profile.liked).toBe(5);
    expect(profile.likes.length).toBeGreaterThan(0);
    expect(profile.likes.every((like) => like.affinity > 0)).toBe(true);

    const { seed, page } = await enough(call, 60);
    const likedIds = new Set(liked.map((post) => post.id));

    expect(page.ready).toBe(true);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.some((item) => likedIds.has(item.id))).toBe(false);
    expect(Object.values(page.why).some((why) => why.because.length > 0)).toBe(true);

    expect(await count("select count(*) as n from for_you_picks")).toBeGreaterThanOrEqual(page.items.length);

    const asked = upstream.requests.filter((path) => path.startsWith("/posts.json")).map((path) => decodeURIComponent(path));

    expect(asked.some((path) => path.includes("score:>=10"))).toBe(true);
    expect(asked.some((path) => !path.includes("score:>=10") && path.includes("tags="))).toBe(true);

    const searches = upstream.requests.filter((path) => path.startsWith("/posts.json")).length;
    const again = forYouPageSchema.parse((await call("GET", `/for-you?limit=60&seed=${seed}`)).json());

    expect(again.items.map((item) => item.id)).toEqual(page.items.map((item) => item.id));
    expect(upstream.requests.filter((path) => path.startsWith("/posts.json")).length).toBe(searches);
  });

  it("keeps the reason of a down Vote, and a vote for low quality teaches no tag", async () => {
    const instance = await boot();
    const call = await signedIn(instance);
    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());
    const [first, second] = everything.items.filter((post) => post.tags.some((tag) => tag.name === "lylouf"));

    expect(first && second).toBeTruthy();

    for (const post of everything.items.filter((item) => !item.tags.some((tag) => tag.name === "lylouf")).slice(0, 6)) {
      await call("PUT", `/collections/favorites/items/${post.id}`);
    }

    expect((await call("PUT", `/posts/${first?.id}/vote`, { value: -1, reason: "quality" })).statusCode).toBe(200);
    expect((await call("PUT", `/posts/${second?.id}/vote`, { value: -1 })).statusCode).toBe(200);
    expect(await count("select count(*) as n from post_actions where kind = 'vote' and reason = 'quality'")).toBe(1);
    expect(await count("select count(*) as n from post_actions where kind = 'vote' and reason = 'taste'")).toBe(1);

    const profile = tasteProfileSchema.parse((await call("GET", "/taste?source=danbooru")).json());

    expect(profile.disliked).toBe(1);
  });

  it("keeps going past the first round of searches, with no Post twice, until the Source has no more", async () => {
    const instance = await boot();
    const call = await signedIn(instance);

    for (let index = 0; index < 130; index += 1) {
      upstream.addPost({ tags: "endless_tag", score: 50 });
    }

    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=endless_tag&limit=100")).json());

    for (const post of everything.items.slice(0, 6)) {
      await call("PUT", `/collections/favorites/items/${post.id}`);
    }

    const ids: string[] = [];
    const cursors: string[] = [];
    let cursor: string | null = null;

    for (let request = 0; request < 40; request += 1) {
      const query = `/for-you?limit=20&seed=endless${cursor ? `&cursor=${cursor}` : ""}`;
      const page: ReturnType<typeof forYouPageSchema.parse> = forYouPageSchema.parse((await call("GET", query)).json());

      ids.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;

      if (cursor === null) {
        break;
      }

      cursors.push(cursor);
    }

    expect(new Set(ids).size).toBe(ids.length);
    expect(cursors.some((value) => !value.startsWith("0."))).toBe(true);
    // 130 Posts minus the 6 liked: the feed reads all of them across generations, then ends.
    expect(ids.length).toBeGreaterThan(100);
    expect(cursor).toBeNull();
  });

  it("pages through the pool and refuses a bad cursor", async () => {
    const instance = await boot();
    const call = await signedIn(instance);

    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());

    for (const post of everything.items.slice(0, 5)) {
      await call("PUT", `/collections/favorites/items/${post.id}`);
    }

    const { seed } = await enough(call, 60);
    const first = forYouPageSchema.parse((await call("GET", `/for-you?limit=2&seed=${seed}`)).json());

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();

    const second = forYouPageSchema.parse((await call("GET", `/for-you?limit=2&seed=${seed}&cursor=${first.nextCursor}`)).json());

    expect(second.items.some((item) => first.items.some((seen) => seen.id === item.id))).toBe(false);
    expect((await call("GET", "/for-you?cursor=abc")).statusCode).toBe(400);
  });
});
