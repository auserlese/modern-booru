import { describe, expect, it } from "vitest";

import { readyStoryboard, tileIndex, tileStyle, type StoryboardReady } from "./storyboard";

const ready: StoryboardReady = {
  status: "ready",
  sprite: { url: "/s.webp", width: 1600, height: 180 },
  tile: { width: 160, height: 90 },
  columns: 10,
  count: 20,
  interval: 2,
};

describe("tileIndex", () => {
  it("floors time by the interval and clamps to the last tile", () => {
    expect(tileIndex(ready, 0)).toBe(0);
    expect(tileIndex(ready, 3.9)).toBe(1);
    expect(tileIndex(ready, 39)).toBe(19);
    expect(tileIndex(ready, 500)).toBe(19);
    expect(tileIndex(ready, -1)).toBe(0);
  });
});

describe("tileStyle", () => {
  it("scales the sprite to the preview width and positions row by row", () => {
    const style = tileStyle(ready, 25, 80);

    expect(style.height).toBe(45);
    expect(style.backgroundSize).toBe("800px 90px");
    expect(style.backgroundPosition).toBe("-160px -45px");
  });
});

describe("readyStoryboard", () => {
  it("returns the storyboard only when ready and its sprite has loaded", () => {
    expect(readyStoryboard(ready, "/s.webp")).toBe(ready);
    expect(readyStoryboard(ready, null)).toBeNull();
    expect(readyStoryboard({ status: "pending" }, null)).toBeNull();
    expect(readyStoryboard({ status: "unavailable" }, null)).toBeNull();
    expect(readyStoryboard(undefined, null)).toBeNull();
  });
});
