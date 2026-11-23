import { describe, expect, it } from "vitest";

import { matchId } from "./match-id";

describe("matchId", () => {
  it("takes the last numeric path segment", () => {
    expect(matchId("https://danbooru.donmai.us/posts/12607104?q=x")).toBe("12607104");
    expect(matchId("https://www.pixiv.net/en/artworks/98765")).toBe("98765");
  });

  it("is null when there is none or the address is not one", () => {
    expect(matchId("https://example.test/")).toBeNull();
    expect(matchId("not a url")).toBeNull();
  });
});
