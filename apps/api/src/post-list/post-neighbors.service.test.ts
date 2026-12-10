import { describe, expect, it } from "vitest";

import { ANONYMOUS } from "../auth/viewer";
import { MemoryCacheStore, UpstreamCache } from "../sources/cache";
import type { PostQuery } from "../sources/sources.service";
import { PostNeighborsService, type SearchReader } from "./post-neighbors.service";

/** A search whose pages are fixed lists of ids; each cursor is the index of its page. Counts the pages it was asked for. */
function fakeSources(pages: string[][]) {
  const reads: (string | null)[] = [];
  const sources: SearchReader = {
    listingScope: () => Promise.resolve("scope"),
    listPosts: ({ cursor }: PostQuery) => {
      reads.push(cursor);
      const at = cursor === null ? 0 : Number(cursor);
      const ids = pages[at] ?? [];

      return Promise.resolve({
        items: ids.map((id) => ({ id })),
        nextCursor: at + 1 < pages.length ? String(at + 1) : null,
      });
    },
  };

  return { sources, reads };
}

const search = { source: "danbooru" as const, q: "aphractal", raw: false };

function service(pages: string[][]) {
  const fake = fakeSources(pages);
  const neighbors = new PostNeighborsService(fake.sources, new UpstreamCache(new MemoryCacheStore()));

  return {
    around: (id: string) => neighbors.around(search, id, ANONYMOUS),
    reads: fake.reads,
    /** Replaces what the search answers from now on, as new uploads would. */
    set: (next: string[][]) => pages.splice(0, pages.length, ...next),
  };
}

describe("PostNeighborsService", () => {
  it("answers both sides of a Post inside a page", async () => {
    const { around } = service([["a", "b", "c"]]);

    expect(await around("b")).toEqual({ previous: "a", next: "c" });
  });

  it("reads the next page when the Post is the last one read, so Next never stops at a page edge", async () => {
    const { around, reads } = service([["a", "b"], ["c", "d"]]);

    expect(await around("a")).toEqual({ previous: null, next: "b" });
    expect(await around("b")).toEqual({ previous: "a", next: "c" });
    expect(reads).toEqual([null, "1"]);
  });

  it("steps back across a page edge without reading again", async () => {
    const { around, reads } = service([["a", "b"], ["c", "d"]]);

    await around("b");
    expect(await around("c")).toEqual({ previous: "b", next: "d" });
    expect(reads).toEqual([null, "1"]);
  });

  it("goes past pages the filters left empty", async () => {
    const { around } = service([["a"], [], [], ["b"]]);

    expect(await around("a")).toEqual({ previous: null, next: "b" });
  });

  it("finds a Post a few pages down for a shared link", async () => {
    const { around } = service([["a"], ["b"], ["c"], ["d"]]);

    expect(await around("c")).toEqual({ previous: "b", next: "d" });
  });

  it("has no neighbors at the end of the search", async () => {
    const { around } = service([["a", "b"]]);

    expect(await around("b")).toEqual({ previous: "a", next: null });
  });

  it("has no neighbors for a Post the search does not reach", async () => {
    const { around } = service([["a"], ["b"]]);

    expect(await around("z")).toEqual({ previous: null, next: null });
  });

  it("starts over from the top for a Post newer than the walk", async () => {
    const { around, set } = service([["b", "c"]]);

    await around("b");
    set([["a", "b", "c"]]);

    expect(await around("a")).toEqual({ previous: null, next: "b" });
  });
});
