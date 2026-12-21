import { describe, expect, it } from "vitest";

import { contentEnd, gridGap, gridMetrics, minTileWidth, placeTiles, serverTileSizes, tileVertically } from "./layout";

const square = (count: number) => Array.from({ length: count }, () => ({ width: 100, height: 100 }));

describe("gridMetrics", () => {
  it("fills the width exactly with the columns it picks", () => {
    for (const width of [360, 768, 1280, 1920]) {
      const { columns, columnWidth, gap } = gridMetrics(width);

      expect(columns * columnWidth + (columns - 1) * gap).toBeCloseTo(width, 5);
    }
  });

  it("never goes below two columns", () => {
    expect(gridMetrics(100).columns).toBe(2);
  });

  it("shows more, smaller tiles as density rises", () => {
    const columns = [1, 4, 7, 10].map((density) => gridMetrics(1400, density).columns);

    expect(columns).toEqual(columns.toSorted((a, b) => a - b));
    expect(columns[3]).toBeGreaterThan(columns[0] ?? 0);
  });
});

describe("density scale", () => {
  it("follows the design: 300 minus 22 a step, never under 90, and phones get bigger tiles", () => {
    expect(minTileWidth(1)).toBe(278);
    expect(minTileWidth(10)).toBe(90);
    expect(minTileWidth(10, true)).toBe(150);
    expect(minTileWidth(1, true)).toBe(218);
  });

  it("tightens the gap as density rises, and keeps 6 on a phone", () => {
    expect([1, 4, 5, 7, 8, 10].map((density) => gridGap(density))).toEqual([10, 10, 6, 6, 2, 2]);
    expect(gridGap(10, true)).toBe(6);
  });
});

describe("placeTiles", () => {
  const metrics = { columns: 3, gap: 10, columnWidth: 100 };

  it("lays uniform tiles square, row by row", () => {
    const { tiles, height } = placeTiles(square(5), "uniform", metrics);

    expect(tiles[3]).toMatchObject({ x: 0, y: 110, width: 100, height: 100 });
    expect(height).toBe(210);
  });

  it("drops each masonry tile in the shortest column", () => {
    const shapes = [
      { width: 100, height: 200 },
      { width: 100, height: 100 },
      { width: 100, height: 100 },
      { width: 100, height: 100 },
    ];
    const { tiles } = placeTiles(shapes, "masonry", metrics);

    expect(tiles.map((tile) => tile.x)).toEqual([0, 110, 220, 110]);
    expect(tiles[3]?.y).toBe(110);
  });
});

describe("tileVertically", () => {
  it("moves to the tile under or over, and stops at the edge", () => {
    const { tiles } = placeTiles(square(6), "uniform", { columns: 3, gap: 10, columnWidth: 100 });

    expect(tileVertically(tiles, 1, 1)).toBe(4);
    expect(tileVertically(tiles, 4, -1)).toBe(1);
    expect(tileVertically(tiles, 1, -1)).toBeNull();
  });
});

describe("contentEnd", () => {
  it("is zero with no tiles", () => {
    expect(contentEnd([])).toBe(0);
  });

  it("is where the shortest column ends, the first place empty space shows", () => {
    const metrics = { columns: 2, gap: 0, columnWidth: 100 };
    const { tiles } = placeTiles(
      [
        { width: 1, height: 2 },
        { width: 1, height: 1 },
        { width: 1, height: 1 },
      ],
      "masonry",
      metrics
    );

    // Column 0 holds the tall tile (200); column 1 holds two short ones (100 + 100).
    expect(contentEnd(tiles)).toBe(200);
    expect(contentEnd(tiles.slice(0, 2))).toBe(100);
  });
});

describe("serverTileSizes", () => {
  it("falls back to the wide tile after the phone rules", () => {
    expect(serverTileSizes(4, 248).endsWith(", 248px")).toBe(true);
  });

  it("names the phone's two columns by the viewport, not a fixed width", () => {
    expect(serverTileSizes(4, 248)).toContain("(max-width: 720px) calc((100vw - 38px) / 2)");
  });

  it("agrees with gridMetrics on where a third column starts", () => {
    const { columns } = gridMetrics(600 - 32, 4, true);
    const sizes = serverTileSizes(4, 248);

    expect(columns).toBe(3);
    expect(sizes).toContain("(min-width: 590px) calc((100vw - 44px) / 3)");
    expect(gridMetrics(589 - 32, 4, true).columns).toBe(2);
  });
});
