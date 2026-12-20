import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runAdapterContract } from "../../../test/adapter-contract";
import { baseUrls } from "../../../test/base-urls";
import { E621_EXPORT_PATH, type FakeBooru, startFakeBooru } from "../../../test/fake-boorus";
import { type SourceAdapter, sourcePageSchema } from "../adapter";
import type { SourceCredential } from "../credentials";
import { MemoryBucketStore } from "../limits/bucket-store";
import { RateLimiter } from "../limits/rate-limiter";
import { createRegistry } from "../registry";
import { normalizePost } from "./e621.adapter";
import { e621PostListSchema } from "./e621.schemas";

let upstream: FakeBooru;

beforeAll(async () => {
  upstream = await startFakeBooru("e621");
});

afterAll(async () => {
  await upstream.close();
});

beforeEach(() => {
  upstream.reset();
});

function adapter(options: { credential?: SourceCredential; userAgent?: string } = {}): SourceAdapter {
  return createRegistry({
    limiter: new RateLimiter(new MemoryBucketStore(), {
      now: () => Date.now(),
      sleep: () => Promise.resolve(),
    }),
    userAgent: options.userAgent ?? "Unibooru-test",
    rateScale: 100,
    baseUrls: baseUrls({ e621: upstream.url }),
    credentials: options.credential ? { e621: options.credential } : {},
  }).get("e621");
}

runAdapterContract("e621", () => ({
  adapter: adapter(),
  knownPostId: "4990",
  unknownPostId: "1",
  knownTag: "scenery",
  unknownTag: "definitely_not_a_tag",
  autocompletePrefix: "scen",
  pagedQuery: "scenery",
  holdsUnsafePosts: true,
  pool: { id: "31", unknownId: "9999", orderedPostIds: ["4996", "4990", "4998", "4991", "4999"] },
  notesPostId: "4990",
  catalogTag: { name: "artist_one", category: "artist" },
}));

async function scanned() {
  const tags = [];

  for await (const page of adapter().reads.catalog?.scan() ?? []) {
    tags.push(...page);
  }

  return tags;
}

describe("e621 adapter", () => {
  it("works without a key, and says who it is on every request", async () => {
    await adapter().listPosts({ query: "scenery", cursor: null, limit: 3, safe: false });
    await adapter().getPost("4990");

    expect(upstream.headers.length).toBeGreaterThan(1);
    expect(upstream.headers.every((headers) => headers["user-agent"] === "Unibooru-test")).toBe(true);
    expect(upstream.headers.every((headers) => headers.authorization === undefined)).toBe(true);
  });

  it("signs with HTTP Basic, never with a query parameter", async () => {
    const signed = adapter({ credential: { kind: "e621", login: "someone", apiKey: "k3y" } });

    await signed.listPosts({ query: "", cursor: null, limit: 2, safe: false });

    expect(upstream.headers[0]?.authorization).toBe(`Basic ${Buffer.from("someone:k3y").toString("base64")}`);
    expect(upstream.requests[0]).not.toContain("k3y");
  });

  it("does not turn a refused User-Agent into the user's problem", async () => {
    await expect(adapter({ userAgent: " " }).getPost("4990")).rejects.toMatchObject({
      code: "upstream_unavailable",
    });
  });

  it("reads 503 as the 2 requests per second cap and a bad key as forbidden", async () => {
    upstream.fail({ status: 503 });
    await expect(adapter().getPost("4990")).rejects.toMatchObject({ code: "upstream_rate_limited" });

    upstream.fail({ status: 401, body: JSON.stringify({ success: false, reason: "bad key" }) });
    await expect(adapter().getPost("4990")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("reads 422 as a search that was too complex", async () => {
    upstream.fail({ status: 422, body: "{}" });

    await expect(adapter().listPosts({ query: "a", cursor: null, limit: 3, safe: false })).rejects.toMatchObject({
      code: "tag_limit_exceeded",
    });
  });

  it("asks for the legacy shape, one rating for Safe mode, and keeps a rating of its own", async () => {
    const a = adapter();

    await a.listPosts({ query: "scenery", cursor: null, limit: 3, safe: true });
    await a.listPosts({ query: "scenery -rating:e", cursor: null, limit: 3, safe: true });

    const sent = upstream.requests.map((path) => new URL(path, "http://x").searchParams);

    expect(sent.map((query) => query.get("v1"))).toEqual(["true", "true"]);
    expect(sent.map((query) => query.get("tags"))).toEqual(["rating:s scenery", "scenery -rating:e"]);
  });

  it("pages by id for the newest-first order and by number for any other", async () => {
    const a = adapter();
    const byId = await a.listPosts({ query: "scenery", cursor: null, limit: 10, safe: false });
    const sorted = await a.listPosts({ query: "scenery order:score", cursor: null, limit: 10, safe: false });

    await a.listPosts({ query: "scenery", cursor: byId.nextCursor, limit: 10, safe: false });
    await a.listPosts({ query: "scenery order:score", cursor: sorted.nextCursor, limit: 10, safe: false });

    const pages = upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("page"));

    expect(pages).toEqual([null, null, "b4991", "2"]);
    await expect(
      a.listPosts({ query: "scenery order:score", cursor: byId.nextCursor, limit: 10, safe: false })
    ).rejects.toMatchObject({ code: "invalid_cursor" });
  });

  it("maps e621's categories into ours: species and lore are general, contributor is meta", async () => {
    const post = await adapter().getPost("4990");
    const felid = (await adapter().getPost("4999")).tags.find((tag) => tag.name === "felid");
    const lore = (await adapter().getPost("4998")).tags.find((tag) => tag.name === "lore_note");

    expect(post.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist", postCount: 8 });
    expect(post.tags.find((tag) => tag.name === "highres")).toMatchObject({ category: "meta" });
    expect(felid).toMatchObject({ category: "general", postCount: 4 });
    expect(lore).toMatchObject({ category: "general" });
    expect(await adapter().getTag("felid")).toMatchObject({ category: "general" });
  });

  it("has no general rating: the Source's safe is ours g, and a post carries sizes, score and favorites", async () => {
    const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

    expect(post).toMatchObject({
      id: "e621:5000",
      rating: "g",
      score: 0,
      favCount: 1,
      width: 1200,
      height: 900,
      pageUrl: "https://e621.net/posts/5000",
      originUrl: "https://www.pixiv.net/artworks/1000",
    });
    expect(post?.createdAt).toBe("2026-09-21T19:13:20.000Z");
    expect(post?.media.display.map((image) => image.width)).toEqual([850, 1200]);
  });

  it("reads a video's size and duration straight from the post", async () => {
    const [video] = (await adapter().listPosts({ query: "id:4985", cursor: null, limit: 1, safe: false })).items;

    expect(video).toMatchObject({ kind: "video", duration: 4 });
    expect(video?.media.video).toMatchObject({ mimeType: "video/webm", size: 2048 });
    expect(video?.media.poster).toHaveLength(1);
  });

  it("skips a post whose file the reader may not see, instead of failing the page", () => {
    const [raw] = e621PostListSchema.parse({
      posts: [
        {
          id: 9,
          created_at: "2026-01-01T00:00:00.000-05:00",
          file: { width: 10, height: 10, ext: "jpg", size: 1, md5: "a".repeat(32), url: null },
          preview: { width: 5, height: 5, url: null },
          sample: { has: false, width: null, height: null, url: null },
          score: { total: 1 },
          tags: {},
          rating: "s",
          fav_count: 0,
        },
      ],
    }).posts;

    expect(raw && normalizePost(raw)).toBeNull();
  });

  it("keeps a page whose previews are site paths, not CDN URLs: a post shows its sample, or is skipped", () => {
    const cdn = "https://static1.e621.net/data";
    const raw = (id: number, previewUrl: string, sampleUrl: string | null) => ({
      id,
      created_at: "2026-01-01T00:00:00.000-05:00",
      file: { width: 1000, height: 800, ext: "png", size: 1, md5: "a".repeat(32), url: `${cdn}/${id}.png` },
      preview: { width: 150, height: 120, url: previewUrl },
      sample: { has: sampleUrl !== null, width: sampleUrl ? 850 : null, height: sampleUrl ? 680 : null, url: sampleUrl },
      score: { total: 1 },
      tags: {},
      rating: "s",
      fav_count: 0,
    });
    const { posts } = e621PostListSchema.parse({
      posts: [
        raw(1, `${cdn}/preview/1.jpg`, null),
        raw(2, "/images/download-preview.png", `${cdn}/sample/2.jpg`),
        raw(3, "/images/download-preview.png", null),
        raw(4, "//static1.e621.net/data/preview/4.jpg", null),
      ],
    });
    const items = posts.flatMap((post) => normalizePost(post) ?? []);

    expect(items.map((post) => post.sourceId)).toEqual(["1", "2"]);
    expect(items[1]?.media.thumb).toEqual([{ url: `${cdn}/sample/2.jpg`, width: 850, height: 680 }]);
    expect(() => sourcePageSchema.parse({ items, nextCursor: null })).not.toThrow();
  });

  it("autocompletes a one or two character prefix, which /tags/autocomplete.json refuses with a 400", async () => {
    const [short] = [await adapter().autocompleteTags("sc", 5), await adapter().autocompleteTags("s", 5)];

    expect(short.map((tag) => tag.name)).toContain("scenery");
    expect(short.every((tag) => tag.name.startsWith("sc"))).toBe(true);
    expect((await adapter().autocompleteTags("s", 5)).length).toBeGreaterThan(0);
    // A wildcard or a list separator typed by the reader is not passed on, and a non-ASCII prefix is not asked at all.
    expect((await adapter().autocompleteTags("s*", 5)).map((tag) => tag.name)).toContain("scenery");
    expect(await adapter().autocompleteTags("ői", 5)).toEqual([]);
  });

  it("looks up aliases and the implication closure with e621ng's own search parameters", async () => {
    const knowledge = await adapter().tagKnowledge(["landscape", "scenery"]);

    expect(upstream.requests.map((request) => decodeURIComponent(request))).toEqual([
      "/tag_aliases.json?search[antecedent_name]=landscape,scenery&search[status]=active&limit=200",
      "/tags.json?search[name]=scenery&limit=1",
      "/tag_implications.json?search[antecedent_name]=scenery&search[status]=active&limit=200",
      "/tag_implications.json?search[antecedent_name]=outdoors&search[status]=active&limit=200",
      "/tag_implications.json?search[antecedent_name]=nature&search[status]=active&limit=200",
    ]);
    expect(knowledge.aliases).toEqual({ landscape: "scenery" });
    expect(knowledge.implications).toEqual({ scenery: ["outdoors", "nature"] });
    expect(knowledge.counts.scenery).toBeGreaterThan(0);
  });

  it("reads its catalog from the daily export in two requests, never from paged /tags.json", async () => {
    const tags = await scanned();

    expect(tags.length).toBeGreaterThan(0);
    expect(upstream.requests).toEqual(["/db_exports.json", E621_EXPORT_PATH]);
  });

  it("folds export categories: species and lore to general with the code kept, contributor to artist, invalid and empty tags skipped", async () => {
    const tags = await scanned();
    const named = (name: string) => tags.find((tag) => tag.name === name);

    expect(named("felid")).toMatchObject({ category: "general", sourceCategory: "5", postCount: 4 });
    expect(named("lore_note")).toMatchObject({ category: "general", sourceCategory: "8" });
    expect(named("contrib_user")).toMatchObject({ category: "artist", sourceCategory: "2", postCount: 3 });
    expect(named("highres")).toMatchObject({ category: "meta", sourceCategory: "7" });
    expect(named("series_x")).toMatchObject({ category: "copyright" });
    expect(named("char_a")).toMatchObject({ category: "character" });
    expect(named("invalid_tag")).toBeUndefined();
    expect(named("unused_tag")).toBeUndefined();
  });

  it("refuses an export that does not match its checksum, and a refused one, instead of returning tags", async () => {
    upstream.corruptExport();
    await expect(scanned()).rejects.toMatchObject({ code: "upstream_unavailable" });

    upstream.reset();
    upstream.fail({ status: 403 });
    await expect(scanned()).rejects.toMatchObject({ code: "upstream_unavailable" });
  });
});
