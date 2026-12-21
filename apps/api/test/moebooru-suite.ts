import { createHash } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { SourceId } from "@unibooru/schemas";

import type { SourceAdapter } from "../src/sources/adapter";
import type { SourceCredential } from "../src/sources/credentials";
import { MemoryBucketStore } from "../src/sources/limits/bucket-store";
import { RateLimiter } from "../src/sources/limits/rate-limiter";
import { createRegistry } from "../src/sources/registry";
import { runAdapterContract } from "./adapter-contract";
import { baseUrls } from "./base-urls";
import { type FakeBooru, startFakeBooru } from "./fake-boorus";

type Site = {
  id: Extract<SourceId, "yandere" | "konachan">;
  name: string;
  /** The salt the site's API help gives, with the password in place of %PASSWORD%. */
  salt: string;
  credential: (login: string, password: string) => SourceCredential;
  pageUrl: (origin: string, id: number) => string;
};

/** What every Moebooru site must do, run against the site's own fake. */
export function runMoebooruSuite(site: Site) {
  let upstream: FakeBooru;

  beforeAll(async () => {
    upstream = await startFakeBooru(site.id);
  });

  afterAll(async () => {
    await upstream.close();
  });

  beforeEach(() => {
    upstream.reset();
  });

  function adapter(credential?: SourceCredential, fetchImpl?: typeof fetch): SourceAdapter {
    return createRegistry({
      limiter: new RateLimiter(new MemoryBucketStore(), {
        now: () => Date.now(),
        sleep: () => Promise.resolve(),
      }),
      userAgent: "Unibooru-test",
      baseUrls: baseUrls({ [site.id]: upstream.url }),
      credentials: credential ? { [site.id]: credential } : {},
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
    }).get(site.id);
  }

  runAdapterContract(site.name, () => ({
    adapter: adapter(),
    knownPostId: "4990",
    unknownPostId: "1",
    knownTag: "scenery",
    unknownTag: "definitely_not_a_tag",
    autocompletePrefix: "scen",
    pagedQuery: "scenery",
    holdsUnsafePosts: true,
    countsOnPost: false,
    pool: { id: "31", unknownId: "9999", orderedPostIds: ["4996", "4990", "4998", "4991", "4999"] },
    notesPostId: "4990",
    catalogTag: { name: "artist_one", category: "artist" },
  }));

  describe(`${site.name} adapter`, () => {
    it("reports a Pool the site answers with an array as not found, for the Pool and its posts", async () => {
      const pools = adapter().reads.pools;

      await expect(pools?.getPool("99441", {})).rejects.toMatchObject({ code: "not_found" });
      await expect(pools?.listPoolPosts("99441", { cursor: null, limit: 30 })).rejects.toMatchObject({ code: "not_found" });
    });

    it("reads anonymously and identifies itself", async () => {
      await adapter().listPosts({ query: "scenery", cursor: null, limit: 3, safe: false });

      const query = new URL(upstream.requests[0] ?? "", "http://x").searchParams;

      expect(query.get("login")).toBeNull();
      expect(query.get("password_hash")).toBeNull();
      expect(upstream.headers[0]?.["user-agent"]).toBe("Unibooru-test");
    });

    it("signs with login and the salted SHA1 of the password", async () => {
      await adapter(site.credential("someone", "hunter2")).listPosts({
        query: "",
        cursor: null,
        limit: 2,
        safe: false,
      });

      const query = new URL(upstream.requests[0] ?? "", "http://x").searchParams;
      const expected = createHash("sha1").update(site.salt.replace("%PASSWORD%", "hunter2")).digest("hex");

      expect(query.get("login")).toBe("someone");
      expect(query.get("password_hash")).toBe(expected);
      expect(upstream.requests[0]).not.toContain("hunter2");
    });

    it("adds Safe mode as rating:safe unless the Query rates itself", async () => {
      const a = adapter();

      await a.listPosts({ query: "scenery", cursor: null, limit: 3, safe: true });
      await a.listPosts({ query: "scenery -rating:explicit", cursor: null, limit: 3, safe: true });

      const tags = upstream.requests.map((path) => new URL(path, "http://x").searchParams.get("tags"));

      expect(tags).toEqual(["rating:safe scenery", "scenery -rating:explicit"]);
    });

    it("pages by number and ends on a short page", async () => {
      const a = adapter();
      const first = await a.listPosts({ query: "scenery", cursor: null, limit: 10, safe: false });
      const second = await a.listPosts({ query: "scenery", cursor: first.nextCursor, limit: 10, safe: false });

      expect(new URL(upstream.requests[1] ?? "", "http://x").searchParams.get("page")).toBe("2");
      expect(second.items).toHaveLength(6);
      expect(second.nextCursor).toBeNull();
    });

    it("normalizes a still: unix date, rating, media, origin and no favorites count", async () => {
      const [post] = (await adapter().listPosts({ query: "id:5000", cursor: null, limit: 1, safe: false })).items;

      expect(post).toMatchObject({
        id: `${site.id}:5000`,
        kind: "image",
        rating: "g",
        favCount: null,
        duration: null,
        width: 1200,
        height: 900,
        pageUrl: site.pageUrl(upstream.url, 5000),
        originUrl: "https://www.pixiv.net/artworks/1000",
      });
      expect(post?.createdAt).toBe("2026-09-21T14:13:20.000Z");
      expect(post?.media.display.map((image) => image.width)).toEqual([850, 1200]);
      expect(post?.media.thumb[0]).toMatchObject({ width: 200 });
    });

    it("reads a video's size from the post and shows its preview as the poster", async () => {
      const [video] = (await adapter().listPosts({ query: "id:4985", cursor: null, limit: 1, safe: false })).items;

      expect(video).toMatchObject({ kind: "video", duration: null });
      expect(video?.media.video).toMatchObject({ mimeType: "video/webm", size: 2048 });
      expect(video?.media.poster).toHaveLength(1);
    });

    it("learns tag types from the tag summary once, since a post lists names only", async () => {
      const a = adapter();
      const first = await a.getPost("5000");
      const second = await a.getPost("4998");

      expect(first.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist" });
      expect(first.tags.find((tag) => tag.name === "series_x")).toMatchObject({ category: "copyright" });
      expect(first.tags.find((tag) => tag.name === "char_a")).toMatchObject({ category: "character" });
      expect(first.tags.find((tag) => tag.name === "scenery")).toMatchObject({ category: "general" });
      expect(second.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "artist" });
      expect(upstream.requests.filter((path) => path.startsWith("/tag/summary.json"))).toHaveLength(1);
    });

    it("keeps a post readable when the tag summary fails, and does not ask again soon", async () => {
      let summaries = 0;
      const flaky: typeof fetch = (input, init) => {
        if ((input instanceof Request ? input.url : input.toString()).includes("/tag/summary.json")) {
          summaries += 1;

          return Promise.resolve(new Response("", { status: 500 }));
        }

        return fetch(input, init);
      };
      const a = adapter(undefined, flaky);
      const first = await a.getPost("5000");

      await a.getPost("4998");

      expect(first.tags.find((tag) => tag.name === "artist_one")).toMatchObject({ category: "general" });
      expect(summaries).toBe(1);
    });

    it("reads the whole catalog in one tag.json?limit=0 request and keeps the site's own category code", async () => {
      const scanned = [];

      for await (const page of adapter().reads.catalog?.scan() ?? []) {
        scanned.push(...page);
      }

      expect(upstream.requests.filter((path) => path.startsWith("/tag"))).toEqual(["/tag.json?limit=0"]);
      expect(scanned.find((tag) => tag.name === "artist_one")).toMatchObject({ sourceCategory: "1" });
    });

    it("reports a catalog it cannot read as an error, never as an empty one", async () => {
      upstream.fail({ status: 500 });

      await expect(adapter().reads.catalog?.scan()[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: "upstream_unavailable" });
    });

    it("finds a tag by exact name among the LIKE matches Moebooru returns", async () => {
      const a = adapter();

      await expect(a.getTag("blue")).rejects.toMatchObject({ code: "not_found" });
      expect(await a.getTag("moss")).toMatchObject({ name: "moss", category: "general" });
      expect(await a.getTag("artist_one")).toMatchObject({ category: "artist", postCount: 8 });
    });

    it("answers 421 as rate limited and 403 as forbidden", async () => {
      // Node retries a 421 once on a new connection, so the throttle answers twice.
      upstream.fail({ status: 421 }, 2);
      await expect(adapter().listPosts({ query: "a", cursor: null, limit: 3, safe: false })).rejects.toMatchObject({
        code: "upstream_rate_limited",
      });

      upstream.fail({ status: 403 });
      await expect(adapter(site.credential("me", "secret")).getPost("5000")).rejects.toMatchObject({ code: "forbidden" });

      // Shut out without a key (a hotlink or bot rule at the site's edge), it is the Source that is unavailable to us, not a file we may not show.
      upstream.fail({ status: 403 });
      await expect(adapter().getPost("5000")).rejects.toMatchObject({ code: "upstream_unavailable" });
    });
  });
}
