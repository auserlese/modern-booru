import { readFileSync } from "node:fs";

import { z } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { baseUrls } from "../../../test/base-urls";
import { runAdapterContract } from "../../../test/adapter-contract";
import { FAKE_CLIP, type FakeDanbooru, startFakeDanbooru } from "../../../test/fake-danbooru";
import { MemoryBucketStore } from "../limits/bucket-store";
import { RateLimiter } from "../limits/rate-limiter";
import { createRegistry } from "../registry";
import type { SourceAdapter } from "../adapter";
import { SourceError } from "../errors";
import { encodeCursor } from "../cursor";
import { normalizePost } from "./danbooru.adapter";
import { danbooruPostSchema } from "./danbooru.schemas";

let upstream: FakeDanbooru;

beforeAll(async () => {
  upstream = await startFakeDanbooru();
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

function adapter(): SourceAdapter {
  // A real limiter on a fresh bucket per test, with no waiting: these tests stay under the burst.
  const limiter = new RateLimiter(new MemoryBucketStore(), {
    now: () => Date.now(),
    sleep: () => Promise.resolve(),
  });

  return createRegistry({
    limiter,
    userAgent: "Nocturne-test",
    baseUrls: baseUrls({ danbooru: upstream.url }),
  }).get("danbooru");
}

runAdapterContract("Danbooru", () => ({
  adapter: adapter(),
  knownPostId: "12607104",
  unknownPostId: "1",
  knownTag: "scenery",
  unknownTag: "definitely_not_a_tag",
  autocompletePrefix: "scen",
  pagedQuery: "scenery",
  holdsUnsafePosts: true,
  // 12999999 is a Post the fake hides, so the Pool's order is what remains.
  pool: { id: "7001", unknownId: "9999", orderedPostIds: ["12606674", "12606686", "12606671", "12607104"] },
  notesPostId: "12607104",
}));

describe("Danbooru adapter", () => {
  it("takes a rate limit slot for every upstream request, the post lookup and its tag lookup included", async () => {
    let slots = 0;

    class CountingLimiter extends RateLimiter {
      override acquire(...args: Parameters<RateLimiter["acquire"]>) {
        slots += 1;
        return super.acquire(...args);
      }
    }

    const registry = createRegistry({
      limiter: new CountingLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      }),
      userAgent: "Nocturne-test",
      baseUrls: baseUrls({ danbooru: upstream.url }),
    });

    await registry.get("danbooru").getPost("12607104");

    expect(upstream.requests).toHaveLength(2);
    expect(slots).toBe(2);
  });

  it("normalizes a still post: tags by category, renditions from variants, pixiv origin", async () => {
    const post = await adapter().getPost("12607104");

    expect(post).toMatchObject({
      id: "danbooru:12607104",
      kind: "image",
      rating: "g",
      createdAt: "2026-11-22T22:13:05.488Z",
      width: 2480,
      height: 2480,
      originUrl: "https://www.pixiv.net/artworks/152100655",
      pageUrl: "https://danbooru.donmai.us/posts/12607104",
    });
    expect(post.tags.find((tag) => tag.name === "sumassha_t_t")).toMatchObject({
      category: "artist",
    });
    expect(post.tags.find((tag) => tag.name === "original")).toMatchObject({
      category: "copyright",
    });
    expect(post.tags.find((tag) => tag.name === "highres")).toMatchObject({ category: "meta" });
    expect(post.tags.find((tag) => tag.name === "scenery")).toMatchObject({
      category: "general",
      postCount: 76801,
    });
    expect(post.media.thumb.map((image) => image.width)).toEqual([180, 360, 720]);
    expect(post.media.display.map((image) => image.width)).toEqual([850, 2480]);
  });

  it("treats a video as a video whose display image is its poster", async () => {
    const post = await adapter().getPost("12607208");

    expect(post.kind).toBe("video");
    expect(post.media.display).toHaveLength(1);
    expect(post.media.display[0]?.url).toContain("/720x720/");
  });

  it("gives a video its upstream file, size and duration, kept server side", async () => {
    const post = await adapter().getPost("12607208");

    expect(post.duration).toBeGreaterThan(0);
    expect(post.media.video).toMatchObject({ mimeType: "video/webm", size: FAKE_CLIP.size });
    expect(post.media.poster).toHaveLength(1);
    expect(post.media.poster[0]?.url).toContain("/720x720/");
  });

  it("gives an image no video, duration or poster", async () => {
    const post = await adapter().getPost("12607104");

    expect(post.duration).toBeNull();
    expect(post.media.video).toBeNull();
    expect(post.media.poster).toEqual([]);
  });

  it("shows a gif by its own file and keeps a still poster", async () => {
    const post = await adapter().getPost("12607003");

    expect(post.kind).toBe("gif");
    expect(post.media.display).toHaveLength(1);
    expect(post.media.display[0]?.url).toMatch(/\/original\/.*\.gif$/);
    expect(post.media.poster[0]?.url).toContain("/720x720/");
  });

  it("skips a video whose size the Source does not give, since a range cannot be answered without it", () => {
    const json: unknown = JSON.parse(readFileSync("test/fixtures/danbooru/post-video.json", "utf8"));
    const [raw] = z.array(danbooruPostSchema).parse(json);
    const withoutSize = danbooruPostSchema.parse({
      ...raw,
      file_size: undefined,
      media_asset: { variants: raw?.media_asset?.variants },
    });

    expect(normalizePost(withoutSize)).toBeNull();
    expect(normalizePost(danbooruPostSchema.parse(raw))).not.toBeNull();
  });

  it("pages by id, so a cursor never skips or repeats when new posts arrive", async () => {
    const first = await adapter().listPosts({
      query: "scenery",
      cursor: null,
      limit: 3,
      safe: true,
    });
    await adapter().listPosts({ query: "scenery", cursor: first.nextCursor, limit: 3, safe: true });

    expect(upstream.requests[1]).toContain(`page=b${first.items.at(-1)?.sourceId}`);
  });

  it("pages by number for a query ordered by anything but id, and rejects a cursor from the other kind", async () => {
    const first = await adapter().listPosts({
      query: "order:score",
      cursor: null,
      limit: 2,
      safe: true,
    });
    await adapter().listPosts({
      query: "order:score",
      cursor: first.nextCursor,
      limit: 2,
      safe: true,
    });

    expect(upstream.requests[1]).toContain("page=2");
    await expect(
      adapter().listPosts({ query: "scenery", cursor: first.nextCursor, limit: 2, safe: true })
    ).rejects.toMatchObject({ code: "invalid_cursor" });
  });

  it("puts Safe mode in the upstream query without costing a search tag", async () => {
    await adapter().listPosts({ query: "scenery", cursor: null, limit: 2, safe: true });
    await adapter().listPosts({ query: "scenery", cursor: null, limit: 2, safe: false });

    expect(upstream.requests[0]).toContain("tags=rating%3Ag%2Cs+scenery");
    expect(upstream.requests[1]).toContain("tags=scenery&");
  });

  it("maps Danbooru's anonymous tag limit to tag_limit_exceeded", async () => {
    await expect(
      adapter().listPosts({ query: "scenery moss highres", cursor: null, limit: 2, safe: true })
    ).rejects.toMatchObject({ code: "tag_limit_exceeded" });
  });

  it("maps 429 to upstream_rate_limited, keeping Retry-After", async () => {
    upstream.fail({ status: 429, headers: { "retry-after": "7" } });

    await expect(adapter().getTag("scenery")).rejects.toMatchObject({
      code: "upstream_rate_limited",
      retryAfterSeconds: 7,
    });
  });

  it("maps 5xx to upstream_unavailable", async () => {
    upstream.fail({ status: 503 });

    await expect(adapter().getTag("scenery")).rejects.toMatchObject({
      code: "upstream_unavailable",
    });
  });

  it("maps a refused connection to upstream_unavailable", async () => {
    const dead = createRegistry({
      limiter: new RateLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      }),
      userAgent: "Nocturne-test",
      baseUrls: baseUrls({ danbooru: "http://127.0.0.1:1" }),
    }).get("danbooru");

    await expect(dead.getTag("scenery")).rejects.toBeInstanceOf(SourceError);
    await expect(dead.getTag("scenery")).rejects.toMatchObject({ code: "upstream_unavailable" });
  });

  it("rejects a hand-made cursor of the right shape but a bad value", async () => {
    const forged = encodeCursor({ kind: "before", id: -4 });

    await expect(
      adapter().listPosts({ query: "", cursor: forged, limit: 2, safe: true })
    ).rejects.toMatchObject({
      code: "invalid_cursor",
    });
  });

  it("looks up aliases and implications with Danbooru's documented comma search", async () => {
    const knowledge = await adapter().tagKnowledge(["landscape", "tree"]);

    const relations = upstream.requests
      .map((request) => decodeURIComponent(request))
      .filter((request) => request.startsWith("/tag_"));

    expect(relations).toEqual([
      "/tag_aliases.json?search[antecedent_name_comma]=landscape,tree&search[status]=active&limit=100",
      "/tag_implications.json?search[antecedent_name_comma]=scenery,tree&search[status]=active&limit=200",
      "/tag_implications.json?search[antecedent_name_comma]=nature&search[status]=active&limit=200",
    ]);
    expect(knowledge.aliases).toEqual({ landscape: "scenery" });
    expect(knowledge.implications).toEqual({ tree: ["nature"] });
  });
});
