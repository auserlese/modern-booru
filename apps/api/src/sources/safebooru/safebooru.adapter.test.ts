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
    userAgent: "Nocturne-test",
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
    expect(upstream.headers[0]?.["user-agent"]).toBe("Nocturne-test");
  });

  it("builds file URLs from directory, image and hash, since the post carries no file_url", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post?.media.thumb[0]?.url).toMatch(/\/thumbnails\/[0-9a-f]{4}\/thumbnail_[0-9a-f]{32}\.jpg$/);
    expect(post?.media.display.map((image) => image.url)).toEqual([
      expect.stringMatching(/\/samples\/[0-9a-f]{4}\/sample_[0-9a-f]{32}\.jpg$/),
      expect.stringMatching(/\/images\/[0-9a-f]{4}\/[0-9a-f]{32}\.jpg$/),
    ]);
  });

  it("dates a post by its change time when there is no created_at, and reads safe as s", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post).toMatchObject({ rating: "s", createdAt: "2026-09-21T14:13:20.000Z", favCount: null });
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
      { name: "a&amp;b", count: 8, type: 1 },
      { name: "x", count: 2, type: 0 },
    ]);
  });

  it("dresses a Post's tags with categories and counts from the XML lookup", async () => {
    const post = await adapter().getPost("5000");

    expect(post.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist", postCount: 8 });
    expect(post.tags.find((tag) => tag.name === "series_x")).toMatchObject({ category: "copyright" });
  });

  it("keeps Safe mode's exclusions out of a Query that rates itself", async () => {
    const a = adapter();

    await a.listPosts({ query: "scenery", cursor: null, limit: 3, safe: true });
    await a.listPosts({ query: "scenery rating:questionable", cursor: null, limit: 3, safe: true });

    const tags = upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("tags"));

    expect(tags).toEqual(["-rating:questionable -rating:explicit scenery", "scenery rating:questionable"]);
  });
});
