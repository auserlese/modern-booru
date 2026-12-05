import { describe, expect, it } from "vitest";

import type { Post } from "~/shared/api";

import { estimateDetailPixelWidth, previewOf, selectRenditionForWidth } from "./srcset";

function makePost(overrides: Partial<Post> & { display?: Post["renditions"]["display"] }): Post {
  const { display, ...rest } = overrides;

  return {
    id: "danbooru:1",
    source: "danbooru",
    sourceId: "1",
    rating: "g",
    createdAt: "2026-01-01T00:00:00.000Z",
    score: 10,
    favCount: 5,
    width: 3000,
    height: 2000,
    kind: "image",
    tags: [],
    originUrl: null,
    pageUrl: "https://danbooru.donmai.us/posts/1",
    duration: null,
    video: null,
    blacklistedBy: null,
    renditions: {
      thumb: [
        { url: "/img/thumb-340", width: 340, height: 227 },
        { url: "/img/thumb-720", width: 720, height: 480 },
      ],
      display: display ?? [
        { url: "/img/sample-850", width: 850, height: 567 },
        { url: "/img/display-1280", width: 1280, height: 853 },
        { url: "/img/display-1920", width: 1920, height: 1280 },
      ],
      displayAvif: null,
      poster: null,
      placeholder: { url: "/img/placeholder-24", width: 24, height: 16 },
    },
    ...rest,
  };
}

describe("previewOf", () => {
  it("picks the upstream sample when display starts below 1280px with larger cuts", () => {
    const post = makePost({});

    expect(previewOf(post)).toEqual({ url: "/img/sample-850", width: 850, height: 567 });
  });

  it("falls back to the largest thumbnail when there is no smaller sample", () => {
    const post = makePost({
      display: [
        { url: "/img/display-1280", width: 1280, height: 853 },
        { url: "/img/display-1920", width: 1920, height: 1280 },
      ],
    });

    expect(previewOf(post)).toEqual({ url: "/img/thumb-720", width: 720, height: 480 });
  });

  it("returns null while standIn is reusing thumbnails as display", () => {
    const base = makePost({});
    const standIn = makePost({ display: base.renditions.thumb });

    expect(previewOf(standIn)).toBeNull();
  });

  it("returns null for gifs, videos, and small originals already within thumbnail width", () => {
    expect(previewOf(makePost({ kind: "gif" }))).toBeNull();
    expect(previewOf(makePost({ kind: "video" }))).toBeNull();
    expect(
      previewOf(
        makePost({
          width: 600,
          height: 400,
          display: [{ url: "/img/display-600", width: 600, height: 400 }],
        })
      )
    ).toBeNull();
  });
});

describe("estimateDetailPixelWidth and selectRenditionForWidth", () => {
  it("matches desktop fit width scaled by DPR and picks the covering rendition", () => {
    const target = estimateDetailPixelWidth(
      { width: 3000, height: 2000 },
      { width: 1440, height: 900, dpr: 2 }
    );

    // Stage is 996x804; 3000x2000 fits at 996x664 -> 1992 physical px.
    expect(Math.round(target)).toBe(1992);

    const list = [
      { url: "/img/850", width: 850, height: 567 },
      { url: "/img/1280", width: 1280, height: 853 },
      { url: "/img/1920", width: 1920, height: 1280 },
    ];

    expect(selectRenditionForWidth(list, 1000).url).toBe("/img/1280");
    expect(selectRenditionForWidth(list, target).url).toBe("/img/1920");
  });
});
