import { describe, expect, it } from "vitest";

import { spriteSize, storyboardLayout } from "./layout";

describe("storyboardLayout", () => {
  it("gives a long landscape video 100 tiles, 10 to a row, spread over the whole duration", () => {
    const layout = storyboardLayout(600, { width: 1920, height: 1080 });

    expect(layout).toEqual({
      tile: { width: 160, height: 90 },
      columns: 10,
      count: 100,
      interval: 6,
    });
    expect(spriteSize(layout)).toEqual({ width: 1600, height: 900 });
  });

  it("gives a short video one tile per started second, in a single row", () => {
    const layout = storyboardLayout(4.2, { width: 640, height: 480 });

    expect(layout.count).toBe(5);
    expect(layout.columns).toBe(5);
    expect(layout.interval).toBeCloseTo(0.84);
    expect(spriteSize(layout)).toEqual({ width: 800, height: 120 });
  });

  it("keeps a portrait frame's aspect with an even tile height", () => {
    const layout = storyboardLayout(30, { width: 1080, height: 1920 });

    expect(layout.tile).toEqual({ width: 160, height: 284 });
    expect(spriteSize(layout)).toEqual({ width: 1600, height: 852 });
  });

  it("leaves the last row partly empty when the count does not fill it", () => {
    expect(spriteSize(storyboardLayout(23, { width: 16, height: 9 }))).toEqual({
      width: 1600,
      height: 270,
    });
  });

  it("never asks for less than one tile or one second per tile", () => {
    expect(storyboardLayout(0.3, { width: 100, height: 100 })).toMatchObject({
      count: 1,
      columns: 1,
      interval: 0.3,
    });
    expect(storyboardLayout(150, { width: 100, height: 100 }).interval).toBe(1.5);
  });
});
