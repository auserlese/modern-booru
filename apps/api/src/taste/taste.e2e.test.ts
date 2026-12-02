import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { forYouPageSchema, postPageSchema, postSchema, tasteProfileSchema } from "@unibooru/schemas";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import { CatalogRefresher } from "../catalog/catalog-refresher";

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

/** The cards of a list that carry a tag, which only the Post itself says for an Account. */
async function carrying<TCard extends { id: string }>(
  call: Awaited<ReturnType<typeof signedIn>>,
  cards: readonly TCard[],
  tag: string
): Promise<TCard[]> {
  const tagged = await Promise.all(
    cards.map(async (card) => ({
      card,
      has: postSchema.parse((await call("GET", `/posts/${card.id}`)).json()).tags.some((t) => t.name === tag),
    }))
  );

  return tagged.filter((entry) => entry.has).map((entry) => entry.card);
}

async function count(text: string, params: unknown[] = []): Promise<number> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.object({ n: z.coerce.number() }).parse((await pool.query(text, params)).rows[0]).n;
  } finally {
    await pool.end();
  }
}

async function tagNamesInCatalog(): Promise<Set<string>> {
  const pool = new Pool({ connectionString: database.url });

  try {
    return new Set(
      z.array(z.object({ name: z.string() })).parse((await pool.query("select name from tags where source = 'danbooru'")).rows).map((row) => row.name)
    );
  } finally {
    await pool.end();
  }
}

async function storedTags() {
  const pool = new Pool({ connectionString: database.url });

  try {
    return z.array(z.object({ tags: z.array(z.object({ name: z.string(), category: z.string() })) })).parse(
      (await pool.query("select tags from post_actions where tags is not null and kind = 'favorite'")).rows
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
    const liked = (await carrying(call, everything.items, "outdoors")).slice(0, 5);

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

  it("builds taste per Source: ratings on Danbooru teach nothing to Gelbooru", async () => {
    const instance = await boot();
    const call = await signedIn(instance);
    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());
    const pool = new Pool({ connectionString: database.url });
    const gelbooruLikes = async (n: number, from: number) => {
      const { rows } = await pool.query("select id from \"user\" order by created_at desc limit 1");
      const accountId = z.object({ id: z.string() }).parse(rows[0]).id;

      for (let index = from; index < from + n; index += 1) {
        // oxlint-disable-next-line no-await-in-loop
        await pool.query(
          `insert into post_actions (account_id, post_id, kind, source, value, sync_state, tags)
           values ($1, $2, 'favorite', 'gelbooru', 1, 'local', $3)`,
          [accountId, `gelbooru:${index}`, JSON.stringify([{ name: "gel_tag", category: "general" }])]
        );
      }
    };

    try {
      await gelbooruLikes(5, 1);

      const before = tasteProfileSchema.parse((await call("GET", "/taste?source=gelbooru")).json());

      expect(before).toMatchObject({ liked: 5, ready: true });

      for (const post of everything.items.slice(0, 6)) {
        await call("PUT", `/collections/favorites/items/${post.id}`);
      }

      const danbooru = tasteProfileSchema.parse((await call("GET", "/taste?source=danbooru")).json());
      const after = tasteProfileSchema.parse((await call("GET", "/taste?source=gelbooru")).json());

      expect(danbooru.liked).toBe(6);
      // Ratings age by the clock, so affinities agree to a few digits, not exactly.
      expect(after).toMatchObject({ liked: before.liked, disliked: before.disliked, ready: true });
      expect(after.likes.map((like) => like.name)).toEqual(before.likes.map((like) => like.name));
      expect(after.likes[0]?.affinity).toBeCloseTo(before.likes[0]?.affinity ?? 0, 5);
    } finally {
      await pool.end();
    }
  });

  it("shows a new rating on the next read, though the model is kept between reads", async () => {
    const instance = await boot();
    const call = await signedIn(instance);
    const pool = new Pool({ connectionString: database.url });

    try {
      const { rows } = await pool.query('select id from "user" order by created_at desc limit 1');
      const accountId = z.object({ id: z.string() }).parse(rows[0]).id;
      const like = (index: number) =>
        pool.query(
          `insert into post_actions (account_id, post_id, kind, source, value, sync_state, tags)
           values ($1, $2, 'favorite', 'gelbooru', 1, 'local', $3)`,
          [accountId, `gelbooru:${index}`, JSON.stringify([{ name: "gel_tag", category: "general" }])]
        );
      const liked = async () => tasteProfileSchema.parse((await call("GET", "/taste?source=gelbooru")).json()).liked;

      for (let index = 1; index <= 5; index += 1) {
        // oxlint-disable-next-line no-await-in-loop
        await like(index);
      }

      expect(await liked()).toBe(5);
      expect(await liked()).toBe(5);

      await like(6);

      expect(await liked()).toBe(6);
    } finally {
      await pool.end();
    }
  });

  it("is not ready on a Source with too few liked Posts, whatever the Account liked elsewhere", async () => {
    const instance = await boot();
    const call = await signedIn(instance);
    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());

    for (const post of everything.items.slice(0, 5)) {
      await call("PUT", `/collections/favorites/items/${post.id}`);
    }

    expect(forYouPageSchema.parse((await call("GET", "/for-you?source=danbooru&seed=a")).json()).ready).toBe(true);
    expect(forYouPageSchema.parse((await call("GET", "/for-you?source=gelbooru&seed=a")).json())).toMatchObject({
      ready: false,
      items: [],
    });
    expect(tasteProfileSchema.parse((await call("GET", "/taste?source=gelbooru")).json())).toMatchObject({ liked: 0, ready: false });
  });

  it("keeps the reason of a down Vote, and a vote for low quality teaches no tag", async () => {
    const instance = await boot();
    const call = await signedIn(instance);
    const everything = postPageSchema.parse((await call("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());
    const [first, second] = await carrying(call, everything.items, "lylouf");

    expect(first && second).toBeTruthy();

    const others = new Set((await carrying(call, everything.items, "lylouf")).map((item) => item.id));

    for (const post of everything.items.filter((item) => !others.has(item.id)).slice(0, 6)) {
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

  it("ranks the same from the Tag catalog as from the Source's counts, with the Source's tag lookups refused", async () => {
    const instance = await boot();
    const first = await signedIn(instance);
    const everything = postPageSchema.parse((await first("GET", "/posts?source=danbooru&q=scenery&limit=100")).json());
    const liked = (await carrying(first, everything.items, "outdoors")).slice(0, 5);

    for (const post of liked) {
      await first("PUT", `/collections/favorites/items/${post.id}`);
    }

    await enough(first, 60);
    const profile = tasteProfileSchema.parse((await first("GET", "/taste")).json());

    expect(upstream.requests.some((path) => path.includes("name_comma"))).toBe(true);

    // A second Account with the same Favorites, so nothing the first one kept can answer for it.
    const second = await signedIn(instance);

    for (const post of liked) {
      await second("PUT", `/collections/favorites/items/${post.id}`);
    }

    await instance.get(CatalogRefresher).refresh("danbooru");
    upstream.reset();
    upstream.refuseTagLookups(true);
    const { page: fromCatalog } = await enough(second, 60);
    const profileAgain = tasteProfileSchema.parse((await second("GET", "/taste")).json());

    expect(fromCatalog.ready).toBe(true);
    expect(fromCatalog.items.length).toBeGreaterThan(0);
    expect(profileAgain.likes.map((like) => like.name)).toEqual(profile.likes.map((like) => like.name));
    // Ratings age by the clock, so affinities agree to a few digits, not exactly.
    for (const [index, like] of profileAgain.likes.entries()) {
      expect(like.affinity).toBeCloseTo(profile.likes[index]?.affinity ?? 0, 3);
    }
    // The fake's catalog holds only the tags its fixtures know, so a name outside it may still be asked (and is refused,
    // which leaves the ranking as it was); a name the catalog holds never is.
    const held = await tagNamesInCatalog();
    const asked = upstream.requests
      .filter((path) => path.startsWith("/tags.json"))
      .flatMap((path) => (new URL(path, "http://x").searchParams.get("search[name_comma]") ?? "").split(","));

    expect(asked.filter((name) => held.has(name))).toEqual([]);
  });
});
