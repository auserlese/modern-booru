import { describe, expect, it } from "vitest";

import { postPageUrl } from "./page-url";

describe("postPageUrl", () => {
  it("writes each family of boards its own address", () => {
    expect(postPageUrl("danbooru", "danbooru.donmai.us", "123")).toBe(
      "https://danbooru.donmai.us/posts/123"
    );
    expect(postPageUrl("e621", "e621.net", "9")).toBe("https://e621.net/posts/9");
    expect(postPageUrl("gelbooru", "gelbooru.com", "5")).toBe(
      "https://gelbooru.com/index.php?page=post&s=view&id=5"
    );
    expect(postPageUrl("safebooru", "safebooru.org", "5")).toBe(
      "https://safebooru.org/index.php?page=post&s=view&id=5"
    );
    expect(postPageUrl("yandere", "yande.re", "77")).toBe("https://yande.re/post/show/77");
    expect(postPageUrl("konachan", "konachan.net", "77")).toBe("https://konachan.net/post/show/77");
  });

  it("keeps an odd id from breaking out of the address", () => {
    expect(postPageUrl("danbooru", "danbooru.donmai.us", "1/../x?y")).toBe(
      "https://danbooru.donmai.us/posts/1%2F..%2Fx%3Fy"
    );
  });
});
