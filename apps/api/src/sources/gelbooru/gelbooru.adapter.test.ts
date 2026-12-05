import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runAdapterContract } from "../../../test/adapter-contract";
import { baseUrls } from "../../../test/base-urls";
import { type FakeBooru, startFakeBooru } from "../../../test/fake-boorus";
import type { SourceAdapter } from "../adapter";
import type { SourceCredential } from "../credentials";
import { encodeCursor } from "../cursor";
import { MemoryBucketStore } from "../limits/bucket-store";
import { RateLimiter } from "../limits/rate-limiter";
import { createRegistry } from "../registry";
import { parseGelbooruDate } from "../shared/helpers";

const KEY: SourceCredential = { kind: "gelbooru", userId: "42", apiKey: "secret-key" };

let upstream: FakeBooru;

beforeAll(async () => {
  upstream = await startFakeBooru("gelbooru");
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

function adapter(credential: SourceCredential | null = KEY): SourceAdapter {
  const limiter = new RateLimiter(new MemoryBucketStore(), {
    now: () => Date.now(),
    sleep: () => Promise.resolve(),
  });

  return createRegistry({
    limiter,
    userAgent: "Unibooru-test",
    baseUrls: baseUrls({ gelbooru: upstream.url }),
    credentials: credential ? { gelbooru: credential } : {},
  }).get("gelbooru");
}

runAdapterContract("Gelbooru", () => ({
  adapter: adapter(),
  knownPostId: "4990",
  unknownPostId: "1",
  knownTag: "scenery",
  unknownTag: "definitely_not_a_tag",
  autocompletePrefix: "scen",
  pagedQuery: "scenery",
  holdsUnsafePosts: true,
  catalogTag: { name: "artist_one", category: "artist" },
}));

async function sweep(a: SourceAdapter) {
  const pages = [];

  for await (const page of a.reads.catalog?.scan() ?? []) {
    pages.push(page);
  }

  return pages;
}

describe("Gelbooru catalog scan", () => {
  it("pages by ascending id, 100 rows at a time, ends on the empty page, and keeps the site's own type code", async () => {
    const pages = await sweep(adapter());
    const tags = pages.flat();

    // 12 dataset tags and 234 extras: 100, 100, 46, then the empty page that ends it.
    expect(pages.map((page) => page.length)).toEqual([100, 100, 46]);

    const queries = upstream.requests.map((path) => Object.fromEntries(new URL(path, "http://x").searchParams));

    expect(queries).toHaveLength(4);
    expect(queries[0]).toMatchObject({ s: "tag", json: "1", orderby: "id", order: "ASC", after_id: "0", limit: "100", user_id: "42" });
    expect(Number(queries[1]?.after_id)).toBeGreaterThan(0);
    expect(tags.find((tag) => tag.name === "deprecated_two")).toMatchObject({ category: "general", sourceCategory: "2" });
    expect(tags.find((tag) => tag.name === "deprecated_six")).toMatchObject({ category: "general", sourceCategory: "6" });
    expect(tags.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character", sourceCategory: "4" });
    expect(tags.find((tag) => tag.name === "highres")).toMatchObject({ category: "meta" });
    expect(tags.some((tag) => tag.postCount === 0)).toBe(true);
  });

  it("reports its position after each page and resumes after a given one, and declares its pacing", async () => {
    const catalog = adapter().reads.catalog;
    const reported: string[] = [];
    const first: unknown[] = [];

    for await (const page of catalog?.scan(undefined, { report: (cursor) => reported.push(cursor) }) ?? []) {
      first.push(page);

      if (first.length === 2) {
        break;
      }
    }

    expect(reported).toHaveLength(2);
    upstream.reset();

    const resumed = [];

    for await (const page of catalog?.scan(undefined, { cursor: reported[1], report: () => undefined }) ?? []) {
      resumed.push(page);
    }

    expect(upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("after_id"))).toEqual([
      reported[1],
      expect.any(String),
    ]);
    expect(resumed.flat()).toHaveLength(46);
    expect(catalog?.pacing).toMatchObject({ pagesPerBurst: 500, jitter: 0.25 });
  });

  it("signs with the server key even when the request context would carry another", async () => {
    await sweep(adapter());

    expect(upstream.requests.every((path) => new URL(path, "http://x").searchParams.get("api_key") === "secret-key")).toBe(true);
  });

  it("refuses without sending anything when the server has no key", async () => {
    await expect(sweep(adapter(null))).rejects.toMatchObject({ code: "credentials_required" });
    expect(upstream.requests).toEqual([]);
  });

  it("reports a refused key as forbidden", async () => {
    const strict = await startFakeBooru("gelbooru", { key: { user: "1", secret: "other" } });

    try {
      const registry = createRegistry({
        limiter: new RateLimiter(new MemoryBucketStore(), { now: () => Date.now(), sleep: () => Promise.resolve() }),
        userAgent: "Unibooru-test",
        baseUrls: baseUrls({ gelbooru: strict.url }),
        credentials: { gelbooru: KEY },
      });

      await expect(sweep(registry.get("gelbooru"))).rejects.toMatchObject({ code: "forbidden" });
    } finally {
      await strict.close();
    }
  });

  it("fails when the site answers a server error, rather than ending quietly", async () => {
    upstream.fail({ status: 500 });
    await expect(sweep(adapter())).rejects.toMatchObject({ code: "upstream_unavailable" });
  });

  it("makes no per-name request for a post's tags the catalog holds", async () => {
    await adapter().getPost("4990", undefined, {
      localCounts: (names) => Promise.resolve(Object.fromEntries(names.map((name) => [name, 10]))),
    });

    expect(upstream.requests.filter((path) => path.includes("s=tag"))).toEqual([]);
  });
});

describe("Gelbooru adapter", () => {
  it("answers credentials_required without sending anything when it has no key", async () => {
    const bare = adapter(null);

    await expect(bare.listPosts({ query: "", cursor: null, limit: 3, safe: false })).rejects.toMatchObject({
      code: "credentials_required",
    });
    await expect(bare.getPost("4990")).rejects.toMatchObject({ code: "credentials_required" });
    expect(upstream.requests).toEqual([]);
  });

  it("prefers the request's own Credential over the server's", async () => {
    await adapter().listPosts({
      query: "",
      cursor: null,
      limit: 1,
      safe: false,
      context: { credential: { kind: "gelbooru", userId: "7", apiKey: "mine" } },
    });

    const query = new URL(upstream.requests[0] ?? "", "http://x").searchParams;

    expect(query.get("user_id")).toBe("7");
    expect(query.get("api_key")).toBe("mine");
  });

  it("sends the key and the DAPI parameters, and identifies itself", async () => {
    await adapter().listPosts({ query: "scenery", cursor: null, limit: 5, safe: false });

    const query = new URL(upstream.requests[0] ?? "", "http://x").searchParams;

    expect(Object.fromEntries(query)).toMatchObject({
      page: "dapi",
      s: "post",
      q: "index",
      json: "1",
      tags: "scenery",
      limit: "5",
      pid: "0",
      user_id: "42",
      api_key: "secret-key",
    });
    expect(upstream.headers[0]?.["user-agent"]).toBe("Unibooru-test");
  });

  it("keeps Safe mode out of a Query that names its own rating, and adds it otherwise", async () => {
    const a = adapter();

    await a.listPosts({ query: "scenery", cursor: null, limit: 3, safe: true });
    await a.listPosts({ query: "scenery rating:questionable", cursor: null, limit: 3, safe: true });

    const tags = upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("tags"));

    expect(tags).toEqual([
      "-rating:sensitive -rating:questionable -rating:explicit scenery",
      "scenery rating:questionable",
    ]);
  });

  it("pages by pid and ends at the total the Source reports", async () => {
    const a = adapter();
    const first = await a.listPosts({ query: "scenery", cursor: null, limit: 10, safe: false });
    const second = await a.listPosts({ query: "scenery", cursor: first.nextCursor, limit: 10, safe: false });

    expect(first.nextCursor).not.toBeNull();
    expect(second.items).toHaveLength(6);
    expect(second.nextCursor).toBeNull();
    expect(new URL(upstream.requests[1] ?? "", "http://x").searchParams.get("pid")).toBe("1");
  });

  it("stops where the API stops paging, limit times pid over 20 000", async () => {
    const page = await adapter().listPosts({
      query: "scenery",
      cursor: encodeCursor({ pid: 199 }),
      limit: 100,
      safe: false,
    });

    expect(page.nextCursor).toBeNull();
  });

  it("normalizes a still: ratings, dates, media and tags from the post list", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post).toMatchObject({
      id: "gelbooru:5000",
      kind: "image",
      rating: "g",
      favCount: null,
      width: 1200,
      height: 900,
      pageUrl: "https://gelbooru.com/index.php?page=post&s=view&id=5000",
      originUrl: "https://www.pixiv.net/artworks/1000",
    });
    expect(post?.createdAt).toBe("2026-09-21T14:13:20.000Z");
    expect(post?.media.display.map((image) => image.width)).toEqual([850, 1200]);
    expect(post?.media.thumb[0]).toMatchObject({ width: 200 });
    expect(post?.media.poster).toEqual([]);
  });

  it("dresses a Post's tags with categories and counts on a single lookup", async () => {
    const post = await adapter().getPost("5000");

    expect(post.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist", postCount: 8 });
    expect(post.tags.find((tag) => tag.name === "series_x")).toMatchObject({ category: "copyright" });
    expect(post.tags.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character" });
    expect(post.tags.find((tag) => tag.name === "highres")).toMatchObject({ category: "meta" });
    expect(post.tags.find((tag) => tag.name === "scenery")).toMatchObject({ category: "general" });
    expect(upstream.requests.some((path) => path.includes("s=tag") && path.includes("names="))).toBe(true);
  });

  it("learns tag categories once and shows them on later lists", async () => {
    const a = adapter();

    await a.getPost("5000");

    const [post] = (await a.listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post?.tags.find((tag) => tag.name === "artist_one")?.category).toBe("artist");
  });

  it("gets a video's size from the CDN, since the API has none, and leaves a video it cannot size out", async () => {
    const [video] = (await adapter().listPosts({ query: "id:4985", cursor: null, limit: 1, safe: false })).items;

    expect(video).toMatchObject({ kind: "video", duration: null });
    expect(video?.media.video).toMatchObject({ mimeType: "video/webm", size: 2048 });
    expect(video?.media.poster).toHaveLength(1);
  });

  it("reads Gelbooru's date format in the offset it was written with", () => {
    expect(parseGelbooruDate("Mon Feb 01 12:00:00 -0600 2021")).toBe("2021-02-01T18:00:00.000Z");
    expect(parseGelbooruDate("nonsense")).toBeNull();
  });

  it("says a rate limited key is the Source's, not ours", async () => {
    upstream.fail({ status: 429, headers: { "retry-after": "7" } });

    await expect(adapter().getPost("4990")).rejects.toMatchObject({
      code: "upstream_rate_limited",
      retryAfterSeconds: 7,
    });
  });

  it("tells a refused key from a missing one", async () => {
    upstream.fail({ status: 401 });

    await expect(adapter().getPost("4990")).rejects.toMatchObject({ code: "forbidden" });
  });
});
