import { describe, expect, it } from "vitest";

import { videoSrc } from "./video-src";

describe("videoSrc", () => {
  it("points at our own API by PostId", () => {
    expect(videoSrc("danbooru:123")).toBe("/api/media/video/danbooru%3A123");
  });
});
