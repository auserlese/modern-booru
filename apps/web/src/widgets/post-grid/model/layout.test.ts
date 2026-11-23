import { describe, expect, it } from "vitest";

import { GRID_GAP, gridLayout, toRows } from "./layout";

describe("gridLayout", () => {
  it("fills the width exactly with the columns it picks", () => {
    for (const width of [360, 768, 1280, 1920]) {
      const { columns, tileWidth } = gridLayout(width);

      expect(columns * tileWidth + (columns - 1) * GRID_GAP).toBeCloseTo(width, 5);
    }
  });

  it("never goes below two columns", () => {
    expect(gridLayout(280).columns).toBe(2);
  });

  it("adds columns as the container widens", () => {
    expect(gridLayout(1920).columns).toBeGreaterThan(gridLayout(768).columns);
  });
});

describe("gridLayout density", () => {
  it("shows more, smaller tiles as density rises", () => {
    const columns = [1, 4, 7, 10].map((density) => gridLayout(1400, density).columns);

    expect(columns).toEqual(columns.toSorted((a, b) => a - b));
    expect(columns[3]).toBeGreaterThan(columns[0] ?? 0);
  });

  it("keeps the old layout at the default density", () => {
    expect(gridLayout(1280).columns).toBe(gridLayout(1280, 7).columns);
  });
});

describe("toRows", () => {
  it("keeps order and leaves a short last row", () => {
    expect(toRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
