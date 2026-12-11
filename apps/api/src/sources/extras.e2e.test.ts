import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import {
  moreFromArtistSchema,
  noteListSchema,
  poolPageSchema,
  poolPostsSchema,
  poolSchema,
  postDetailSchema,
  reverseSearchSchema,
  similarPostsSchema,
  sourceListSchema,
} from "@unibooru/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestApp } from "../../test/create-test-app";
import { type FakeDanbooru, startFakeDanbooru } from "../../test/fake-danbooru";
import { type FakeBooru, startFakeBooru } from "../../test/fake-boorus";
import { type FakeSauceNao, startFakeSauceNao } from "../../test/fake-saucenao";

let upstream: FakeDanbooru;
let sauce: FakeSauceNao;
let safebooru: FakeBooru;
let app: NestFastifyApplication | undefined;

beforeAll(async () => {
  upstream = await startFakeDanbooru();
  sauce = await startFakeSauceNao();
  safebooru = await startFakeBooru("safebooru");
});

afterAll(async () => {
  await upstream.close();
  await sauce.close();
  await safebooru.close();
});

beforeEach(() => {
  upstream.reset();
  sauce.requests.length = 0;
  sauce.queue.length = 0;
});

afterEach(async () => {
  await app?.close();
});

async function start(overrides: Parameters<typeof createTestApp>[0] = {}) {
  const created = await createTestApp({ DANBOORU_BASE_URL: upstream.url, SAFEBOORU_BASE_URL: safebooru.url, ...overrides });

  app = created.app;

  return created.app;
}

const withSauce = { SAUCENAO_API_KEY: "server-saucenao-key" } as const;

describe("GET /pools", () => {
  it("lists Pools with a plain description and the Source's own cover, leaving deleted ones out", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/pools?source=danbooru" });
    const page = poolPageSchema.parse(response.json());

    expect(page.items.map((pool) => pool.id)).toEqual(["danbooru:7001", "danbooru:7002"]);

    const [first] = page.items;

    expect(first).toMatchObject({ name: "scenery cats", category: "series", postCount: 5, creator: null });
    expect(first?.description).toBe("Cats on cliffs. alert(1)");
    expect(first?.description).not.toMatch(/[<[]/);
    expect(first?.cover?.id).toBe("danbooru:12606674");
    expect(first?.cover?.renditions.thumb[0]?.url).toMatch(/^https:\/\/cdn\.donmai\.us\//);
  });

  it("searches by name and answers a Source without Pools with a typed error", async () => {
    const instance = await start();
    const found = poolPageSchema.parse((await instance.inject({ method: "GET", url: "/pools?q=ichika" })).json());
    const gelbooru = await instance.inject({ method: "GET", url: "/pools?source=gelbooru" });

    expect(found.items.map((pool) => pool.id)).toEqual(["danbooru:7002"]);
    expect(gelbooru.statusCode).toBe(422);
    expect(gelbooru.json()).toMatchObject({ code: "unsupported_capability" });
  });

  it("gets one Pool and reports a missing or malformed one as not_found", async () => {
    const instance = await start();
    const one = poolSchema.parse((await instance.inject({ method: "GET", url: "/pools/danbooru:7002" })).json());

    expect(one).toMatchObject({ id: "danbooru:7002", category: "collection", postCount: 3 });
    expect((await instance.inject({ method: "GET", url: "/pools/danbooru:9999" })).statusCode).toBe(404);
    expect((await instance.inject({ method: "GET", url: "/pools/nonsense" })).statusCode).toBe(404);
  });
});

describe("GET /pools/:id/posts", () => {
  it("pages in Pool order, skips a Post the reader cannot see and says where each page starts", async () => {
    const instance = await start();
    const seen: string[] = [];
    const offsets: number[] = [];
    let cursor: string | null = null;

    for (let i = 0; i < 6; i++) {
      const query: string = cursor ? `&cursor=${cursor}` : "";
      // oxlint-disable-next-line no-await-in-loop
      const response = await instance.inject({ method: "GET", url: `/pools/danbooru:7001/posts?limit=2${query}` });
      const page = poolPostsSchema.parse(response.json());

      seen.push(...page.items.map((post) => post.sourceId));
      offsets.push(page.offset);
      expect(page.pool.id).toBe("danbooru:7001");
      cursor = page.nextCursor;

      if (!cursor) {
        break;
      }
    }

    expect(seen).toEqual(["12606674", "12606686", "12606671", "12607104"]);
    expect(offsets).toEqual([0, 2, 4]);
  });

  it("rejects a cursor that is not ours", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/pools/danbooru:7001/posts?cursor=zzz" });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "invalid_cursor" });
  });
});

describe("GET /posts/:id/detail", () => {
  it("gives the Post, its capabilities and its notes in one answer, with nothing of an Account for a visitor", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/posts/danbooru:12607104/detail" });
    const detail = postDetailSchema.parse(response.json());

    expect(detail.post.id).toBe("danbooru:12607104");
    expect(detail.capabilities).toContain("notes");
    expect(detail.notes?.postId).toBe("danbooru:12607104");
    expect(detail.notes?.items.length).toBeGreaterThan(0);
    expect(detail.mine).toBeNull();
  });

  it("leaves notes null for a Source that has none, and answers a missing Post as not_found", async () => {
    const instance = await start();
    const safe = postDetailSchema.parse((await instance.inject({ method: "GET", url: "/posts/safebooru:5000/detail" })).json());
    const missing = await instance.inject({ method: "GET", url: "/posts/danbooru:99999999/detail" });

    expect(safe.capabilities).not.toContain("notes");
    expect(safe.notes).toBeNull();
    expect(missing.statusCode).toBe(404);
  });
});

describe("GET /posts/:id/notes", () => {
  it("gives boxes in percent of the original size with plain text and no inactive notes", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/posts/danbooru:12607104/notes" });
    const list = noteListSchema.parse(response.json());

    expect(list.items).toEqual([
      { id: "501", x: 10, y: 20, width: 25, height: 12.5, body: "Hello\nthere", version: 2, updatedAt: "2026-02-03T09:05:06.000Z" },
      { id: "502", x: 50, y: 50, width: 10, height: 5, body: "Bold", version: 1, updatedAt: "2026-02-03T09:05:06.000Z" },
    ]);
  });

  it("is empty for a Post with no notes, and typed for a Source that has none", async () => {
    const instance = await start();
    const none = noteListSchema.parse((await instance.inject({ method: "GET", url: "/posts/danbooru:12606686/notes" })).json());
    const safebooruNotes = await instance.inject({ method: "GET", url: "/posts/safebooru:5000/notes" });

    expect(none.items).toEqual([]);
    expect(safebooruNotes.statusCode).toBe(422);
    expect(safebooruNotes.json()).toMatchObject({ code: "unsupported_capability" });
  });
});

describe("similar and more from the artist", () => {
  it("ranks Posts by how many of the rarest Tags they share and never returns the Post itself", async () => {
    const instance = await start();
    const found = similarPostsSchema.parse(
      (await instance.inject({ method: "GET", url: "/posts/danbooru:12606686/similar?limit=5" })).json()
    );

    expect(found.basis.length).toBeGreaterThan(0);
    expect(found.basis.length).toBeLessThanOrEqual(5);
    expect(found.items.length).toBeGreaterThan(0);
    expect(found.items.some((entry) => entry.post.id === "danbooru:12606686")).toBe(false);
    expect(found.items.map((entry) => entry.shared)).toEqual(found.items.map((entry) => entry.shared).toSorted((a, b) => b - a));

    for (const entry of found.items) {
      expect(entry.post.tags.some((tag) => found.basis.includes(tag.name))).toBe(true);
    }
  });

  it("starts at the number of tags the Source takes, so Danbooru is asked once with two", async () => {
    const instance = await start();
    const found = similarPostsSchema.parse(
      (await instance.inject({ method: "GET", url: "/posts/danbooru:12606686/similar?limit=5" })).json()
    );
    const searches = upstream.requests.filter((path) => path.includes("/posts.json"));

    expect(found.basis).toHaveLength(2);
    expect(searches).toHaveLength(1);
  });

  it("lists the artist's other Posts", async () => {
    const found = moreFromArtistSchema.parse(
      (await (await start()).inject({ method: "GET", url: "/posts/danbooru:12606686/more-from-artist" })).json()
    );

    expect(found.artist).toBe("lylouf");
    expect(found.items.map((post) => post.sourceId).toSorted()).toEqual(["12606671", "12606674"]);
  });

  it("answers not_found for a Post that does not exist", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/posts/danbooru:1/similar" });

    expect(response.statusCode).toBe(404);
  });
});

describe("GET /posts/:id/reverse-search", () => {
  it("uses Danbooru's IQDB for a Danbooru Post: no self match, no broken rows, sorted, with the Source's own thumbnails and no key sent", async () => {
    const instance = await start();
    const response = await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" });
    const search = reverseSearchSchema.parse(response.json());

    expect(search.providers).toEqual(["iqdb"]);
    expect(search.items.map((match) => [match.url, match.similarity])).toEqual([
      ["https://danbooru.donmai.us/posts/12606686", 91.5],
      ["https://danbooru.donmai.us/posts/12606674", 73.2],
    ]);
    expect(search.items[0]).toMatchObject({ provider: "iqdb", sourceName: "Danbooru", width: 1392, height: 2112 });
    expect(search.items[0]?.thumbnail?.url).toMatch(/^https:\/\/cdn\.donmai\.us\//);
    expect(upstream.requests.filter((line) => line.startsWith("/iqdb_queries.json"))).toHaveLength(1);
    expect(sauce.requests).toHaveLength(0);
  });

  it("keeps the answer for a day instead of asking again", async () => {
    const instance = await start();

    await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" });
    await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" });

    expect(upstream.requests.filter((line) => line.startsWith("/iqdb_queries.json"))).toHaveLength(1);
  });

  it("limits one viewer to twelve searches a minute and answers the rest with 429 and Retry-After", async () => {
    const instance = await start();
    const statuses: number[] = [];

    for (let call = 0; call < 14; call++) {
      // eslint-disable-next-line no-await-in-loop -- counted in order
      statuses.push((await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" })).statusCode);
    }

    expect(statuses.slice(0, 12).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(12)).toEqual([429, 429]);

    const refused = await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" });

    expect(refused.headers["retry-after"]).toBeDefined();
    expect(refused.json()).toMatchObject({ code: "too_many_requests" });
  });

  it("adds SauceNAO when the server has a key, searching by the original URL it resolved itself", async () => {
    const instance = await start({ ...withSauce, SAUCENAO_BASE_URL: sauce.url });
    const response = await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search?url=http://evil.example/x.jpg" });
    const search = reverseSearchSchema.parse(response.json());

    expect(search.providers).toEqual(["iqdb", "saucenao"]);
    expect(search.items.map((match) => match.provider)).toEqual(["saucenao", "iqdb", "iqdb", "saucenao", "saucenao"]);
    expect(search.items.find((match) => match.provider === "saucenao")).toMatchObject({ sourceName: "Pixiv", thumbnail: null });
    expect(sauce.requests).toHaveLength(1);
    expect(sauce.requests[0]?.query.url).toMatch(/^https:\/\/cdn\.donmai\.us\//);
    expect(sauce.requests[0]?.query.url).not.toContain("evil");
    expect(sauce.requests[0]?.query.api_key).toBe("server-saucenao-key");
    expect(JSON.stringify(response.json())).not.toContain("server-saucenao-key");
  });

  it("still answers with IQDB's matches when SauceNAO fails", async () => {
    const instance = await start({ ...withSauce, SAUCENAO_BASE_URL: sauce.url });

    sauce.queue.push([429, {}]);

    const partial = reverseSearchSchema.parse(
      (await instance.inject({ method: "GET", url: "/posts/danbooru:12607104/reverse-search" })).json()
    );

    expect(partial.providers).toEqual(["iqdb"]);
  });

  it("says plainly when no provider is configured for the Source", async () => {
    const response = await (await start()).inject({ method: "GET", url: "/posts/safebooru:5000/reverse-search" });

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "reverse_search_unavailable" });
  });
});

describe("capabilities with a SauceNAO key", () => {
  it("gives every Source reverse search, and leaves them as they are without one", async () => {
    const plain = sourceListSchema.parse((await (await start()).inject({ method: "GET", url: "/sources" })).json());
    await app?.close();
    const keyed = sourceListSchema.parse((await (await start(withSauce)).inject({ method: "GET", url: "/sources" })).json());

    expect(plain.items.find((item) => item.id === "gelbooru")?.capabilities).not.toContain("reverse_search");
    expect(keyed.items.every((item) => item.capabilities.includes("reverse_search"))).toBe(true);
  });
});
