import "reflect-metadata";

import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import {
  type BlacklistEntry,
  type CollectionItem,
  type CollectionItemPage,
  type ImportResult,
  type Post,
  type SavedSearch,
  blacklistSchema,
  collectionItemPageSchema,
  collectionListSchema,
  postPageSchema,
} from "@unibooru/schemas";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import type { MailBox } from "../../test/mail-box";
import { createTestDatabase, type TestDatabase } from "../../test/test-database";
import type { Env } from "../config/env";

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

async function boot(overrides: Partial<Env> = {}) {
  const created = await createTestApp(
    { DANBOORU_BASE_URL: upstream.url, ...overrides },
    { databaseUrl: database.url }
  );

  app = created.app;
  mail = created.mail;

  return created.app;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** A browser that remembers cookies between calls. */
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

  return {
    call,
    json: async <T>(method: Method, url: string, body?: unknown) =>
      (await call(method, url, body)).json<T>(),
  };
}

type Web = ReturnType<typeof browser>;

/** A signed-up, verified, logged-in Account. */
async function account(instance: NestFastifyApplication, adultConfirmed = true): Promise<Web> {
  counter += 1;
  const person = { username: `keeper${counter}`, email: `keeper${counter}@example.test` };
  const web = browser(instance);

  await web.call("POST", "/auth/sign-up/email", {
    name: person.username,
    ...person,
    password: "correct horse battery",
    adultConfirmed,
    callbackURL: `${WEB}/login?verified=1`,
  });
  const link = new URL(mail.linkTo(person.email));

  expect(
    (await web.call("GET", `${link.pathname.replace(/^\/api/, "")}${link.search}`)).statusCode
  ).toBe(302);

  return web;
}

async function adultAccount(instance: NestFastifyApplication): Promise<Web> {
  const web = await account(instance);

  expect(
    (await web.call("POST", "/preferences/safe-mode/disable", { confirmAdult: true })).statusCode
  ).toBe(200);

  return web;
}

/**
 * A page of cards with the names of each Post's tags. A card carries them for a visitor only, so they are read from
 * the same page asked for as one; the Account's own page decides which Posts are there.
 */
const posts = async (web: Web, path = "/posts?limit=100") => {
  const page = postPageSchema.parse((await web.call("GET", path)).json());
  if (!app) {
    throw new Error("The app is booted.");
  }

  const visitor = postPageSchema.parse((await browser(app).call("GET", path)).json());
  const names = new Map(visitor.items.map((item) => [item.id, item.tagNames ?? []]));

  return {
    ...page,
    items: page.items.map((item) => Object.assign(item, { names: names.get(item.id) ?? [] })),
  };
};

const itemsOf = async (web: Web, id: string, query = "") =>
  collectionItemPageSchema.parse(
    (await web.call("GET", `/collections/${id}/items${query}`)).json()
  );

async function collection(web: Web, name: string): Promise<string> {
  const response = await web.call("POST", "/collections", { name });

  expect(response.statusCode).toBe(201);

  return response.json<{ id: string }>().id;
}

const uniqueTags = (items: { names: string[] }[]) => [
  ...new Set(items.flatMap((post) => post.names)),
];

/** A tag some, but not all, of the safe Posts carry. */
async function partialTag(web: Web): Promise<{ tag: string; carrying: number; total: number }> {
  const { items } = await posts(web);
  const tag = uniqueTags(items).find((name) => {
    const carrying = items.filter((post) => post.names.includes(name)).length;

    return carrying > 0 && carrying < items.length;
  });

  if (!tag) {
    throw new Error("The fixture has no tag worth blacklisting.");
  }

  return {
    tag,
    carrying: items.filter((post) => post.names.includes(tag)).length,
    total: items.length,
  };
}

describe("collections", () => {
  it("needs an Account for everything", async () => {
    const instance = await boot();
    const anonymous = browser(instance);

    for (const [method, url] of [
      ["GET", "/collections"],
      ["GET", "/collections/favorites/items"],
      ["GET", "/blacklist"],
      ["GET", "/saved-searches"],
      ["POST", "/import/local"],
    ] as const) {
      const response = await anonymous.call(method, url, method === "POST" ? {} : undefined);

      expect(response.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it("makes Favorites on first use, and refuses to rename or delete it", async () => {
    const web = await account(await boot());
    const list = collectionListSchema.parse((await web.call("GET", "/collections")).json());

    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ kind: "favorites", itemCount: 0 });

    const again = collectionListSchema.parse((await web.call("GET", "/collections")).json());

    expect(again.items).toHaveLength(1);
    expect((await web.call("PATCH", "/collections/favorites", { name: "Mine" })).statusCode).toBe(
      403
    );
    expect((await web.call("DELETE", "/collections/favorites")).statusCode).toBe(403);
    expect((await web.call("POST", "/collections", { name: "favorites" })).statusCode).toBe(409);
  });

  it("creates, renames, lists and deletes a Collection, with unique names", async () => {
    const web = await account(await boot());
    const id = await collection(web, "Cats");

    expect((await web.call("POST", "/collections", { name: "cats" })).statusCode).toBe(409);
    expect((await web.call("POST", "/collections", { name: "   " })).statusCode).toBe(400);

    const renamed = await web.call("PATCH", `/collections/${id}`, { name: "Black cats" });

    expect(renamed.json()).toMatchObject({ id, name: "Black cats" });

    const list = collectionListSchema.parse((await web.call("GET", "/collections")).json());

    expect(list.items.map((item) => item.name)).toEqual(["Favorites", "Black cats"]);
    expect((await web.call("DELETE", `/collections/${id}`)).statusCode).toBe(204);
    expect((await web.call("GET", `/collections/${id}/items`)).statusCode).toBe(404);
  });

  it("adds a Post with a snapshot, lists it, tells the membership, and removes it", async () => {
    const web = await account(await boot());
    const id = await collection(web, "Keepers");
    const [first] = (await posts(web)).items;

    if (!first) {
      throw new Error("The fixture has posts.");
    }

    const added = await web.call("PUT", `/collections/${id}/items/${first.id}`);

    expect(added.statusCode).toBe(200);
    expect(added.json<CollectionItem>()).toMatchObject({ postId: first.id, status: "live" });
    expect((await web.call("PUT", `/collections/${id}/items/${first.id}`)).statusCode).toBe(200);

    const page = await itemsOf(web, id);

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.post).toMatchObject({
      id: first.id,
      rating: first.rating,
      width: first.width,
      score: first.score,
    });
    expect(page.items[0]?.post.tags.map((tag) => tag.name)).toEqual(first.names);

    const rows = await rawQuery<{ snapshot: { media: { thumb: unknown[] } } }>(
      "select snapshot from collection_items"
    );

    expect(rows[0]?.snapshot.media.thumb.length).toBeGreaterThan(0);

    const favorites = await web.call("PUT", `/collections/favorites/items/${first.id}`);

    expect(favorites.statusCode).toBe(200);
    expect(
      (
        await web.json<{ memberships: Record<string, string[]> }>(
          "GET",
          `/collections/membership?postIds=${first.id},danbooru:1`
        )
      ).memberships[first.id]
    ).toHaveLength(2);

    const list = collectionListSchema.parse((await web.call("GET", "/collections")).json());

    expect(list.items.map((item) => item.itemCount)).toEqual([1, 1]);
    expect(list.items[0]?.covers).toHaveLength(1);
    expect((await web.call("DELETE", `/collections/${id}/items/${first.id}`)).statusCode).toBe(204);
    expect((await web.call("DELETE", `/collections/${id}/items/${first.id}`)).statusCode).toBe(404);
    expect((await itemsOf(web, id)).items).toHaveLength(0);
  });

  it("pages items newest first with a cursor", async () => {
    const web = await account(await boot());
    const id = await collection(web, "Many");
    const { items } = await posts(web);
    const chosen = items.slice(0, 5);

    for (const post of chosen) {
      // Added one after another so addedAt orders them.
      // oxlint-disable-next-line no-await-in-loop
      await web.call("PUT", `/collections/${id}/items/${post.id}`);
    }

    const first = await itemsOf(web, id, "?limit=2");
    const second = await itemsOf(web, id, `?limit=2&cursor=${first.nextCursor}`);
    const third = await itemsOf(web, id, `?limit=2&cursor=${second.nextCursor}`);
    const ids = [...first.items, ...second.items, ...third.items].map((item) => item.postId);

    expect(ids).toEqual(chosen.map((post) => post.id).toReversed());
    expect(third.nextCursor).toBeNull();
    expect(
      (await web.call("GET", `/collections/${id}/items?cursor=nonsense`)).json()
    ).toMatchObject({
      code: "invalid_cursor",
    });
  });

  it("pages oldest first, filters by Source, and describes each Collection", async () => {
    const web = await account(await boot());
    const id = await collection(web, "Order");
    const { items } = await posts(web);
    const chosen = items.slice(0, 4);

    for (const post of chosen) {
      // oxlint-disable-next-line no-await-in-loop
      await web.call("PUT", `/collections/${id}/items/${post.id}`);
    }

    const oldest = await itemsOf(web, id, "?sort=oldest&limit=3");
    const rest = await itemsOf(web, id, `?sort=oldest&limit=3&cursor=${oldest.nextCursor}`);

    expect([...oldest.items, ...rest.items].map((item) => item.postId)).toEqual(
      chosen.map((post) => post.id)
    );
    expect((await itemsOf(web, id, "?source=e621")).items).toHaveLength(0);
    expect((await itemsOf(web, id, "?source=danbooru")).items.length).toBe(chosen.length);

    const list = collectionListSchema.parse((await web.call("GET", "/collections")).json());
    const described = list.items.find((item) => item.id === id);

    expect(described).toMatchObject({ itemCount: chosen.length, sources: ["danbooru"] });
    expect(described?.lastAddedAt).not.toBeNull();
    expect(list.items.find((item) => item.kind === "favorites")?.lastAddedAt).toBeNull();
  });

  it("copies, moves and removes Posts in a batch", async () => {
    const web = await account(await boot());
    const from = await collection(web, "From");
    const to = await collection(web, "To");
    const { items } = await posts(web);
    const chosen = items.slice(0, 3).map((post) => post.id);

    for (const postId of chosen) {
      // oxlint-disable-next-line no-await-in-loop
      await web.call("PUT", `/collections/${from}/items/${postId}`);
    }

    const batch = (collectionId: string, body: object) =>
      web.call("POST", `/collections/${collectionId}/items/batch`, body);

    expect((await batch(from, { action: "copy", postIds: chosen })).statusCode).toBe(400);
    expect((await batch(from, { action: "copy", postIds: chosen, to: from })).statusCode).toBe(409);
    expect((await batch(from, { action: "copy", postIds: chosen, to })).json()).toEqual({
      done: 3,
    });
    expect((await batch(from, { action: "copy", postIds: chosen, to })).json()).toEqual({
      done: 0,
    });
    expect((await itemsOf(web, from)).items).toHaveLength(3);
    expect((await itemsOf(web, to)).items).toHaveLength(3);

    const [first, ...others] = chosen;

    expect(
      (await batch(from, { action: "move", postIds: [first, others[0]], to: "favorites" })).json()
    ).toEqual({ done: 2 });
    expect((await itemsOf(web, from)).items.map((item) => item.postId)).toEqual([others[1]]);
    expect((await itemsOf(web, "favorites")).items).toHaveLength(2);
    expect((await batch(to, { action: "remove", postIds: chosen })).json()).toEqual({ done: 3 });
    expect((await itemsOf(web, to)).items).toHaveLength(0);
  });

  it("marks an item gone when the Source answers 404 on refresh, and keeps its snapshot", async () => {
    const web = await account(await boot({ COLLECTION_SNAPSHOT_TTL_SECONDS: 0 }));
    const id = await collection(web, "Doomed");
    const [post] = (await posts(web)).items;

    if (!post) {
      throw new Error("The fixture has posts.");
    }

    await web.call("PUT", `/collections/${id}/items/${post.id}`);
    expect((await itemsOf(web, id)).items[0]).toMatchObject({ status: "live" });

    upstream.deletePost(Number(post.sourceId));

    const gone = (await itemsOf(web, id)).items[0];

    expect(gone).toMatchObject({ postId: post.id, status: "gone" });
    expect(gone?.post.tags.length).toBeGreaterThan(0);
    expect(gone?.post.renditions.thumb.length).toBeGreaterThan(0);
  });

  it("keeps the old snapshot, still live, when the Source fails for another reason", async () => {
    const web = await account(await boot({ COLLECTION_SNAPSHOT_TTL_SECONDS: 0 }));
    const id = await collection(web, "Flaky");
    const [post] = (await posts(web)).items;

    await web.call("PUT", `/collections/${id}/items/${post?.id}`);
    upstream.fail({ status: 500 }, 5);

    expect((await itemsOf(web, id)).items[0]).toMatchObject({ postId: post?.id, status: "live" });
  });

  it("does not refresh a fresh snapshot", async () => {
    const web = await account(await boot());
    const id = await collection(web, "Fresh");
    const [post] = (await posts(web)).items;

    await web.call("PUT", `/collections/${id}/items/${post?.id}`);
    upstream.reset();
    await itemsOf(web, id);

    expect(upstream.requests.filter((request) => request.startsWith("/posts/"))).toEqual([]);
  });

  it("keeps Collections of two Accounts apart", async () => {
    const instance = await boot();
    const alice = await account(instance);
    const bob = await account(instance);
    const id = await collection(alice, "Private");
    const [post] = (await posts(alice)).items;

    await alice.call("PUT", `/collections/${id}/items/${post?.id}`);
    await alice.call("PUT", `/collections/favorites/items/${post?.id}`);

    expect((await bob.call("GET", `/collections/${id}/items`)).statusCode).toBe(404);
    expect((await bob.call("PUT", `/collections/${id}/items/${post?.id}`)).statusCode).toBe(404);
    expect((await bob.call("DELETE", `/collections/${id}/items/${post?.id}`)).statusCode).toBe(404);
    expect((await bob.call("PATCH", `/collections/${id}`, { name: "Mine now" })).statusCode).toBe(
      404
    );
    expect((await bob.call("DELETE", `/collections/${id}`)).statusCode).toBe(404);
    expect(
      (
        await bob.json<{ memberships: object }>(
          "GET",
          `/collections/membership?postIds=${post?.id}`
        )
      ).memberships
    ).toEqual({});
    expect((await itemsOf(bob, "favorites")).items).toHaveLength(0);
    expect(
      collectionListSchema
        .parse((await bob.call("GET", "/collections")).json())
        .items.map((item) => item.name)
    ).toEqual(["Favorites"]);
    expect((await itemsOf(alice, id)).items).toHaveLength(1);
  });

  it("applies Safe mode to what an Account may collect and see", async () => {
    const instance = await boot();
    const adult = await adultAccount(instance);
    const careful = await account(instance);
    const unsafe = (await posts(adult)).items.find(
      (post) => post.rating !== "g" && post.rating !== "s"
    );

    if (!unsafe) {
      throw new Error("The fixture has an unsafe post.");
    }

    expect(
      (await careful.call("PUT", `/collections/favorites/items/${unsafe.id}`)).statusCode
    ).toBe(404);
    expect((await adult.call("PUT", `/collections/favorites/items/${unsafe.id}`)).statusCode).toBe(
      200
    );
    expect((await itemsOf(adult, "favorites")).items).toHaveLength(1);

    // Safe mode comes back on: the unsafe item is left out and counted, not revealed.
    await adult.call("PUT", "/preferences", {
      theme: "dark",
      density: 7,
      safeMode: true,
      blacklistMode: "blur",
      translationNotes: true,
      visitedMarks: true,
      hoverPeek: true,
    });

    const page = await itemsOf(adult, "favorites");

    expect(page.items).toHaveLength(0);
    expect(page.hidden).toBe(1);
  });
});

describe("blacklist", () => {
  it("creates normalized entries once, lists them, and refuses what is not an entry", async () => {
    const web = await account(await boot());
    const first = await web.call("POST", "/blacklist", {
      term: "  Black_Cat ",
      source: "danbooru",
    });

    expect(first.statusCode).toBe(201);
    expect(first.json<BlacklistEntry>()).toMatchObject({ term: "black_cat", source: "danbooru" });

    const again = await web.call("POST", "/blacklist", { term: "black_cat", source: "danbooru" });

    expect(again.json<BlacklistEntry>().id).toBe(first.json<BlacklistEntry>().id);

    const everywhere = await web.call("POST", "/blacklist", { term: "black_cat" });

    expect(everywhere.json<BlacklistEntry>()).toMatchObject({ source: null });
    expect(blacklistSchema.parse((await web.call("GET", "/blacklist")).json()).items).toHaveLength(
      2
    );
    expect((await web.call("POST", "/blacklist", { term: "-solo" })).json()).toMatchObject({
      code: "invalid_query",
    });
    expect((await web.call("POST", "/blacklist", { term: "" })).statusCode).toBe(400);
  });

  it("is private to its Account", async () => {
    const instance = await boot();
    const alice = await account(instance);
    const bob = await account(instance);
    const entry = (await alice.call("POST", "/blacklist", { term: "cat" })).json<BlacklistEntry>();

    expect(blacklistSchema.parse((await bob.call("GET", "/blacklist")).json()).items).toEqual([]);
    expect((await bob.call("DELETE", `/blacklist/${entry.id}`)).statusCode).toBe(404);
    expect(
      blacklistSchema.parse((await alice.call("GET", "/blacklist")).json()).items
    ).toHaveLength(1);
    expect((await alice.call("DELETE", `/blacklist/${entry.id}`)).statusCode).toBe(204);
  });

  describe.each([
    ["normal", ""],
    ["raw", "&raw=true"],
  ])("in %s mode", (_name, raw) => {
    it("blurs: the matching Posts stay and name the entry", async () => {
      const web = await account(await boot());
      const { tag, carrying, total } = await partialTag(web);

      await web.call("POST", "/blacklist", { term: tag, source: "danbooru" });

      const page = await posts(web, `/posts?limit=100${raw}`);

      expect(page.items).toHaveLength(total);
      expect(page.hidden).toBe(0);
      expect(page.items.filter((post) => post.blacklistedBy === tag)).toHaveLength(carrying);
      expect(
        page.items.every((post) => (post.blacklistedBy !== null) === post.names.includes(tag))
      ).toBe(true);
    });

    it("hides: the matching Posts go and the page says how many", async () => {
      const web = await account(await boot());
      const { tag, carrying, total } = await partialTag(web);

      await web.call("POST", "/blacklist", { term: tag, source: "danbooru" });
      await web.call("PUT", "/preferences", {
        theme: "dark",
        density: 7,
        safeMode: true,
        blacklistMode: "hide",
        translationNotes: true,
        visitedMarks: true,
        hoverPeek: true,
      });

      const page = await posts(web, `/posts?limit=100${raw}`);

      expect(page.items).toHaveLength(total - carrying);
      expect(page.hidden).toBe(carrying);
      expect(page.items.some((post) => post.names.includes(tag))).toBe(false);
    });

    it("shows everything when the mode is show", async () => {
      const web = await account(await boot());
      const { tag, total } = await partialTag(web);

      await web.call("POST", "/blacklist", { term: tag });
      await web.call("PUT", "/preferences", {
        theme: "dark",
        density: 7,
        safeMode: true,
        blacklistMode: "show",
        translationNotes: true,
        visitedMarks: true,
        hoverPeek: true,
      });

      const page = await posts(web, `/posts?limit=100${raw}`);

      expect(page.items).toHaveLength(total);
      expect(page.items.every((post) => post.blacklistedBy === null)).toBe(true);
    });
  });

  it("scopes an entry to one Source, and null applies to every Source", async () => {
    const web = await account(await boot());
    const { tag, carrying, total } = await partialTag(web);
    const hide = {
      theme: "dark",
      density: 7,
      safeMode: true,
      blacklistMode: "hide",
      translationNotes: true,
      visitedMarks: true,
      hoverPeek: true,
    };

    await web.call("PUT", "/preferences", hide);
    expect(
      (await web.call("POST", "/blacklist", { term: tag, source: "nosuchbooru" })).statusCode
    ).toBe(400);

    const everywhere = (
      await web.call("POST", "/blacklist", { term: tag, source: null })
    ).json<BlacklistEntry>();

    expect((await posts(web)).items).toHaveLength(total - carrying);
    await web.call("DELETE", `/blacklist/${everywhere.id}`);
    expect((await posts(web)).items).toHaveLength(total);
  });

  it("never filters anonymous browsing and marks a Post it would hide when opened directly", async () => {
    const instance = await boot();
    const web = await account(instance);
    const anonymous = browser(instance);
    const { tag, total } = await partialTag(web);

    await web.call("POST", "/blacklist", { term: tag });
    await web.call("PUT", "/preferences", {
      theme: "dark",
      density: 7,
      safeMode: true,
      blacklistMode: "hide",
      translationNotes: true,
      visitedMarks: true,
      hoverPeek: true,
    });

    expect((await posts(anonymous)).items).toHaveLength(total);

    const target = (await posts(anonymous)).items.find((post) => post.names.includes(tag));
    const opened = (await web.call("GET", `/posts/${target?.id}`)).json<Post>();

    expect(opened.blacklistedBy).toBe(tag);
  });

  it("applies to Collection items too: blur marks, hide removes and counts", async () => {
    const web = await account(await boot());
    const { tag } = await partialTag(web);
    const { items } = await posts(web);
    const withTag = items.find((post) => post.names.includes(tag));
    const without = items.find((post) => !post.names.includes(tag));

    await web.call("PUT", `/collections/favorites/items/${withTag?.id}`);
    await web.call("PUT", `/collections/favorites/items/${without?.id}`);
    await web.call("POST", "/blacklist", { term: tag });

    const blurred: CollectionItemPage = await itemsOf(web, "favorites");

    expect(new Set(blurred.items.map((item) => item.post.blacklistedBy))).toEqual(
      new Set([null, tag])
    );
    await web.call("PUT", "/preferences", {
      theme: "dark",
      density: 7,
      safeMode: true,
      blacklistMode: "hide",
      translationNotes: true,
      visitedMarks: true,
      hoverPeek: true,
    });

    const hidden = await itemsOf(web, "favorites");

    expect(hidden.items.map((item) => item.postId)).toEqual([without?.id]);
    expect(hidden.hidden).toBe(1);
  });
});

describe("saved searches", () => {
  it("creates, lists per Source, renames and deletes", async () => {
    const web = await account(await boot());
    const created = await web.call("POST", "/saved-searches", {
      source: "danbooru",
      name: "Cats at night",
      q: "cat night -dog",
    });

    expect(created.statusCode).toBe(201);
    expect(created.json<SavedSearch>()).toMatchObject({
      q: "cat night -dog",
      raw: false,
      source: "danbooru",
    });
    expect(
      (
        await web.call("POST", "/saved-searches", {
          source: "danbooru",
          name: "cats at NIGHT",
          q: "x",
        })
      ).statusCode
    ).toBe(409);

    const { id } = created.json<SavedSearch>();
    const raw = await web.call("POST", "/saved-searches", {
      source: "danbooru",
      name: "Raw one",
      q: "order:rank",
      raw: true,
    });

    expect(raw.json<SavedSearch>().raw).toBe(true);
    expect(
      (await web.json<{ items: SavedSearch[] }>("GET", "/saved-searches?source=danbooru")).items
    ).toHaveLength(2);
    expect((await web.call("GET", "/saved-searches?source=nowhere")).statusCode).toBe(400);
    expect(
      (await web.call("PATCH", `/saved-searches/${id}`, { name: "Night cats" })).json()
    ).toMatchObject({ name: "Night cats" });
    expect((await web.call("DELETE", `/saved-searches/${id}`)).statusCode).toBe(204);
    expect((await web.call("DELETE", `/saved-searches/${id}`)).statusCode).toBe(404);
  });

  it("is private to its Account", async () => {
    const instance = await boot();
    const alice = await account(instance);
    const bob = await account(instance);
    const { id } = (
      await alice.call("POST", "/saved-searches", { source: "danbooru", name: "Mine", q: "cat" })
    ).json<SavedSearch>();

    expect((await bob.json<{ items: SavedSearch[] }>("GET", "/saved-searches")).items).toEqual([]);
    expect((await bob.call("PATCH", `/saved-searches/${id}`, { name: "Stolen" })).statusCode).toBe(
      404
    );
    expect((await bob.call("DELETE", `/saved-searches/${id}`)).statusCode).toBe(404);
    expect(
      (await bob.call("POST", "/saved-searches", { source: "danbooru", name: "Mine", q: "dog" }))
        .statusCode
    ).toBe(201);
  });
});

describe("import of local data", () => {
  it("adds favorites and Blacklist entries, skips what cannot be read, and is safe to repeat", async () => {
    const web = await account(await boot());
    const { items } = await posts(web);
    const body = {
      favorites: [items[0]?.id, items[1]?.id, "danbooru:999999999"],
      blacklist: [{ term: "cat", source: "danbooru" }, { term: "-bad" }],
    };
    const first = (await web.call("POST", "/import/local", body)).json<ImportResult>();

    expect(first).toEqual({
      favoritesAdded: 2,
      favoritesSkipped: 1,
      blacklistAdded: 1,
      blacklistSkipped: 1,
    });

    await web.call("POST", "/import/local", body);

    expect((await itemsOf(web, "favorites")).items).toHaveLength(2);
    expect(blacklistSchema.parse((await web.call("GET", "/blacklist")).json()).items).toHaveLength(
      1
    );
  });
});

async function rawQuery<T extends object>(sql: string): Promise<T[]> {
  const pool = new Pool({ connectionString: database.url, max: 1 });

  try {
    return (await pool.query<T>(sql)).rows;
  } finally {
    await pool.end();
  }
}
