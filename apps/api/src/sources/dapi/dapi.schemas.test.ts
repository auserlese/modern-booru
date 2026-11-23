import { describe, expect, it } from "vitest";

import { dapiPostPageSchema } from "./dapi.schemas";

// Trimmed from one live Safebooru post list (2026-11, three rows): two rows for posts that do not exist, then a real one.
const ghost = (id: number) => ({
  preview_url: "https://safebooru.org/thumbnails//thumbnail_.jpg",
  sample_url: "https://safebooru.org/images//",
  file_url: "https://safebooru.org/images//",
  directory: null,
  hash: null,
  width: null,
  height: null,
  id,
  image: null,
  change: null,
  parent_id: null,
  rating: null,
  sample: false,
  sample_height: null,
  sample_width: null,
  score: null,
  tags: "",
  source: null,
  status: "active",
});

const real = {
  preview_url: "https://safebooru.org/thumbnails/4187/thumbnail_12308ee3c25529b4662d7ef72efeae3c6f12b291.jpg",
  sample_url: "https://safebooru.org/samples/4187/sample_12308ee3c25529b4662d7ef72efeae3c6f12b291.jpg",
  file_url: "https://safebooru.org/images/4187/12308ee3c25529b4662d7ef72efeae3c6f12b291.jpg",
  directory: 4187,
  hash: "07cd8388c7250d8fe207fb1bd276319d",
  width: 4096,
  height: 4096,
  id: 7340685,
  image: "12308ee3c25529b4662d7ef72efeae3c6f12b291.jpg",
  change: 1795449866,
  parent_id: 0,
  rating: "general",
  sample: true,
  sample_height: 850,
  sample_width: 850,
  score: null,
  tags: "1girl scenery solo",
  source: "https://x.com/AstralJoyboy0/status/2122497296860414144",
  status: "active",
};

describe("DAPI post page", () => {
  it("drops rows that are not posts and keeps the real one", () => {
    const page = dapiPostPageSchema.parse([ghost(999999999), ghost(14029915), real]);

    expect(page.posts.map((post) => post.id)).toEqual([7340685]);
  });

  it("drops them inside Gelbooru's wrapper too", () => {
    const page = dapiPostPageSchema.parse({ "@attributes": { count: 3 }, post: [ghost(1), real] });

    expect(page.posts.map((post) => post.id)).toEqual([7340685]);
    expect(page.count).toBe(3);
  });

  it("reads a page of only ghosts as empty", () => {
    expect(dapiPostPageSchema.parse([ghost(1)]).posts).toEqual([]);
  });
});
