import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runAdapterContract } from "../../../test/adapter-contract";
import { baseUrls } from "../../../test/base-urls";
import { type FakeBooru, startFakeBooru } from "../../../test/fake-boorus";
import type { SourceAdapter } from "../adapter";
import { MemoryBucketStore } from "../limits/bucket-store";
import { RateLimiter } from "../limits/rate-limiter";
import { createRegistry } from "../registry";
import { parseTagXml } from "../dapi/dapi.schemas";

let upstream: FakeBooru;

beforeAll(async () => {
  upstream = await startFakeBooru("safebooru");
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

function adapter(): SourceAdapter {
  return createRegistry({
    limiter: new RateLimiter(new MemoryBucketStore(), {
      now: () => Date.now(),
      sleep: () => Promise.resolve(),
    }),
    userAgent: "Unibooru-test",
    baseUrls: baseUrls({ safebooru: upstream.url }),
  }).get("safebooru");
}

runAdapterContract("Safebooru", () => ({
  adapter: adapter(),
  knownPostId: "4990",
  unknownPostId: "1",
  knownTag: "scenery",
  unknownTag: "definitely_not_a_tag",
  autocompletePrefix: "scen",
  pagedQuery: "scenery",
  holdsUnsafePosts: true,
}));

describe("Safebooru adapter", () => {
  it("needs no key and sends none, with the DAPI parameters and its User-Agent", async () => {
    await adapter().listPosts({ query: "scenery", cursor: null, limit: 5, safe: false });

    const query = new URL(upstream.requests[0] ?? "", "http://x").searchParams;

    expect(Object.fromEntries(query)).toEqual({
      page: "dapi",
      s: "post",
      q: "index",
      json: "1",
      tags: "scenery",
      limit: "5",
      pid: "0",
    });
    expect(upstream.headers[0]?.["user-agent"]).toBe("Unibooru-test");
  });

  it("reads the file URLs the post carries, with the directory as the number it is", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post?.media.thumb[0]?.url).toMatch(/\/thumbnails\/\d+\/thumbnail_[0-9a-f]{40}\.jpg$/);
    expect(post?.media.display.map((image) => image.url)).toEqual([
      expect.stringMatching(/\/samples\/\d+\/sample_[0-9a-f]{40}\.jpg$/),
      expect.stringMatching(/\/images\/\d+\/[0-9a-f]{40}\.jpg$/),
    ]);
  });

  it("builds the files from directory and image name when a build omits the URLs", async () => {
    const bare = JSON.stringify([
      { directory: 4187, hash: "f".repeat(32), image: "abc123.jpg", id: 7, width: 100, height: 50, rating: "general", sample: true, sample_width: 80, sample_height: 40, tags: " a b ", change: 1795408254 },
    ]);
    const stub: typeof fetch = () => Promise.resolve(new Response(bare));
    const [post] = (
      await createRegistry({
        limiter: new RateLimiter(new MemoryBucketStore(), { now: () => Date.now(), sleep: () => Promise.resolve() }),
        userAgent: "Unibooru-test",
        baseUrls: baseUrls({ safebooru: "https://safebooru.org" }),
        fetch: stub,
      })
        .get("safebooru")
        .listPosts({ query: "", cursor: null, limit: 1, safe: false })
    ).items;

    expect(post?.score).toBe(0);
    expect(post?.media.thumb[0]?.url).toBe("https://safebooru.org/thumbnails/4187/thumbnail_abc123.jpg");
    expect(post?.media.display.map((image) => image.url)).toEqual([
      "https://safebooru.org/samples/4187/sample_abc123.jpg",
      "https://safebooru.org/images/4187/abc123.jpg",
    ]);
  });

  it("reads a post whose preview and sample sizes are 0 (the site has no such file)", async () => {
    const zeroes = JSON.stringify([
      { directory: 4187, hash: "f".repeat(32), image: "abc123.jpg", id: 8, width: 100, height: 50, rating: "general", sample: false, sample_width: 0, sample_height: 0, preview_width: 0, preview_height: 0, tags: " a ", change: 1795408254 },
    ]);
    const [post] = (
      await createRegistry({
        limiter: new RateLimiter(new MemoryBucketStore(), { now: () => Date.now(), sleep: () => Promise.resolve() }),
        userAgent: "Unibooru-test",
        baseUrls: baseUrls({ safebooru: "https://safebooru.org" }),
        fetch: () => Promise.resolve(new Response(zeroes)),
      })
        .get("safebooru")
        .listPosts({ query: "", cursor: null, limit: 1, safe: false })
    ).items;

    expect(post?.media.thumb[0]?.width).toBeGreaterThan(0);
  });

  it("dates a post by its change time when there is no created_at, and reads general as g", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post).toMatchObject({ rating: "g", createdAt: "2026-09-21T14:13:20.000Z", favCount: null });
  });

  it("answers an empty body as an empty page, and ends paging on a short one", async () => {
    const a = adapter();
    const none = await a.listPosts({ query: "nothing_has_this", cursor: null, limit: 5, safe: false });
    const last = await a.listPosts({ query: "scenery", cursor: null, limit: 100, safe: false });

    expect(none).toEqual({ items: [], nextCursor: null });
    expect(last.nextCursor).toBeNull();
  });

  it("reads tags from XML and ignores a filter the site does not apply", () => {
    const rows = parseTagXml(
      '<?xml version="1.0"?><tags type="array"><tag type="1" count="8" name="a&amp;b" ambiguous="false" id="3"/><tag name="x" id="4" count="2" type="0"></tag></tags>'
    );

    expect(rows).toEqual([
      { id: 3, name: "a&amp;b", count: 8, type: 1 },
      { id: 4, name: "x", count: 2, type: 0 },
    ]);
  });

  it("looks tags up one name at a time, because `names` is ignored, and caps what a Post costs", async () => {
    const post = await adapter().getPost("5000");
    const lookups = upstream.requests.filter((path) => path.includes("s=tag"));

    expect(lookups.length).toBeGreaterThan(0);
    expect(lookups.length).toBeLessThanOrEqual(4);
    expect(lookups.every((path) => path.includes("name=") && !path.includes("names="))).toBe(true);
    expect(post.tags.some((tag) => tag.postCount !== null)).toBe(true);
    expect(post.tags.filter((tag) => tag.postCount === null && tag.category !== "general")).toEqual([]);
  });

  it("keeps Safe mode's exclusions out of a Query that rates itself", async () => {
    const a = adapter();

    await a.listPosts({ query: "scenery", cursor: null, limit: 3, safe: true });
    await a.listPosts({ query: "scenery rating:questionable", cursor: null, limit: 3, safe: true });

    const tags = upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("tags"));

    expect(tags).toEqual(["-rating:sensitive -rating:questionable -rating:explicit scenery", "scenery rating:questionable"]);
  });
});
