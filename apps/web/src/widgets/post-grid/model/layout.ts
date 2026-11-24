import type { GridStyle } from "@/shared/storage";

export const DEFAULT_DENSITY = 7;
/** At or under this width the grid uses its phone sizes and the bottom tab bar replaces the top tabs. */
export const NARROW_PX = 720;

/** The narrowest a tile may be at a density (1 to 10): 1 is large, 10 is small. A phone gets bigger tiles. */
export const minTileWidth = (density: number, narrow = false) =>
  narrow ? Math.max(150, 230 - density * 12) : Math.max(90, 300 - density * 22);

/** The gap shrinks as the tiles do: a dense wall wants hairlines, a loose one wants air. */
export const gridGap = (density: number, narrow = false) =>
  narrow ? 6 : density >= 8 ? 2 : density >= 5 ? 6 : 10;

export type Metrics = { columns: number; gap: number; columnWidth: number };

export function gridMetrics(
  containerWidth: number,
  density: number = DEFAULT_DENSITY,
  narrow = false
): Metrics {
  const gap = gridGap(density, narrow);
  const minTile = minTileWidth(density, narrow);
  const columns = Math.max(2, Math.floor((containerWidth + gap) / (minTile + gap)));

  return { columns, gap, columnWidth: (containerWidth - gap * (columns - 1)) / columns };
}

/** One tile's box in the list, in px from its top-left corner. `span` is how many columns and rows it covers. */
export type Tile = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  span: number;
};

export type Placement = { tiles: Tile[]; height: number };

/** A masonry tile follows its Post's shape, but not so far that one panoramic or one very tall Post owns a column. */
const MIN_RATIO = 0.45;
const MAX_RATIO = 2.2;
const ratioOf = (shape: { width: number; height: number }) =>
  Math.min(MAX_RATIO, Math.max(MIN_RATIO, shape.height / shape.width));

const columnX = ({ columnWidth, gap }: Metrics, column: number) => column * (columnWidth + gap);

/**
 * Puts every Post in a box. Uniform is square cells in reading order; feature is the same with the first cell
 * covering 2 by 2; masonry gives each Post its own shape and drops it in the shortest column.
 */
export function placeTiles(
  shapes: readonly { width: number; height: number }[],
  style: GridStyle,
  metrics: Metrics
): Placement {
  const { columns, gap, columnWidth } = metrics;
  const tiles: Tile[] = [];

  if (style === "masonry") {
    const heights = Array.from({ length: columns }, () => 0);

    for (const [index, shape] of shapes.entries()) {
      const column = heights.indexOf(Math.min(...heights));
      const height = columnWidth * ratioOf(shape);

      tiles.push({
        index,
        x: columnX(metrics, column),
        y: heights[column] ?? 0,
        width: columnWidth,
        height,
        span: 1,
      });
      heights[column] = (heights[column] ?? 0) + height + gap;
    }

    return { tiles, height: Math.max(0, Math.max(...heights) - gap) };
  }

  // Cells taken by the 2 by 2 first tile; the rest fill the free cells in reading order.
  const featured = style === "feature" && columns >= 3 && shapes.length > 0;
  const taken = (row: number, column: number) => featured && row < 2 && column < 2;
  let row = 0;
  let column = 0;
  let rows = 0;

  for (const index of shapes.keys()) {
    if (featured && index === 0) {
      const side = columnWidth * 2 + gap;

      tiles.push({ index, x: 0, y: 0, width: side, height: side, span: 2 });
      rows = 2;
      continue;
    }

    while (taken(row, column)) {
      column += 1;

      if (column >= columns) {
        column = 0;
        row += 1;
      }
    }

    tiles.push({
      index,
      x: columnX(metrics, column),
      y: row * (columnWidth + gap),
      width: columnWidth,
      height: columnWidth,
      span: 1,
    });
    rows = Math.max(rows, row + 1);
    column += 1;

    if (column >= columns) {
      column = 0;
      row += 1;
    }
  }

  return { tiles, height: rows === 0 ? 0 : rows * columnWidth + (rows - 1) * gap };
}

/**
 * The tile above or below `from`, in the column the tile sits over: the nearest one whose horizontal span
 * overlaps the middle of this one. Null at the edge.
 */
export function tileVertically(tiles: readonly Tile[], from: number, direction: 1 | -1): number | null {
  const start = tiles[from];

  if (!start) {
    return null;
  }

  const middle = start.x + start.width / 2;
  let best: Tile | null = null;

  for (const tile of tiles) {
    const beyond = direction === 1 ? tile.y >= start.y + start.height : tile.y + tile.height <= start.y;
    const over = tile.x <= middle && middle <= tile.x + tile.width;

    if (beyond && over) {
      const distance = Math.abs(tile.y - start.y);

      if (best === null || distance < Math.abs(best.y - start.y)) {
        best = tile;
      }
    }
  }

  return best?.index ?? null;
}
