import { describe, expect, it } from "vitest";

import type { Post } from "@/shared/api";

import { featuredOf, fillSlots, MOSAIC_SIZE, SLOT_RATIOS } from "./mosaic";

const post = (id: number, width: number, height: number, extra: Partial<Post> = {}): Post => ({
  id: `danbooru:${id}`,
  source: "danbooru",
  sourceId: String(id),
  rating: "g",
  createdAt: "2026-01-01T00:00:00.000Z",
  score: 1,
  favCount: 0,
  width,
  height,
  kind: "image",
  tags: [],
  originUrl: null,
  pageUrl: "https://example.test",
  duration: null,
  video: null,
  blacklistedBy: null,
  renditions: {
    thumb: [{ url: "/t", width: 1, height: 1 }],
    display: [{ url: "/d", width: 1, height: 1 }],
    displayAvif: null,
    poster: null,
    placeholder: { url: "/p", width: 1, height: 1 },
  },
  ...extra,
});

describe("the auth art collage", () => {
  it("shows every still safe post once, in at most 18 slots, and keeps the featured one", () => {
    const posts = Array.from({ length: 30 }, (_, index) => post(index, 100, 100 + index * 7));
    const slots = fillSlots(posts);
    const shown = slots.filter((slot) => slot !== null);

    expect(slots).toHaveLength(MOSAIC_SIZE);
    expect(new Set(shown).size).toBe(MOSAIC_SIZE);
    expect(shown).toContain(posts[0]);
  });

  it("skips gifs, videos and unsafe ratings, and leaves slots empty when posts run out", () => {
    const posts = [
      post(1, 100, 150),
      post(2, 100, 150, { kind: "gif" }),
      post(3, 100, 150, { kind: "video" }),
      post(4, 100, 150, { rating: "q" }),
    ];

    expect(fillSlots(posts).filter((slot) => slot !== null)).toEqual([posts[0]]);
    expect(featuredOf(posts.slice(1))).toBeUndefined();
  });

  it("puts a post in the slot closest to its shape", () => {
    const wide = post(1, 200, 100);

    expect(fillSlots([wide]).indexOf(wide)).toBe(SLOT_RATIOS.indexOf(1));
  });
});
