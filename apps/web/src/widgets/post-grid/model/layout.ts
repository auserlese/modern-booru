import { clamp } from "es-toolkit";
import type { GridStyle } from "~/shared/storage";

export const DEFAULT_DENSITY = 4;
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

/** One tile's box in the list, in px from its top-left corner. */
export type Tile = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Placement = { tiles: Tile[]; height: number };

/** A masonry tile follows its Post's shape, but not so far that one panoramic or one very tall Post owns a column. */
const MIN_RATIO = 0.45;
const MAX_RATIO = 2.2;
const ratioOf = (shape: { width: number; height: number }) =>
  clamp(shape.height / shape.width, MIN_RATIO, MAX_RATIO);

const columnX = ({ columnWidth, gap }: Metrics, column: number) => column * (columnWidth + gap);

/**
 * Puts every Post in a box. Uniform is square cells in reading order; masonry gives each Post its own shape and
 * drops it in the shortest column.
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
      });
      heights[column] = (heights[column] ?? 0) + height + gap;
    }

    return { tiles, height: Math.max(0, Math.max(...heights) - gap) };
  }

  for (const index of shapes.keys()) {
    tiles.push({
      index,
      x: columnX(metrics, index % columns),
      y: Math.floor(index / columns) * (columnWidth + gap),
      width: columnWidth,
      height: columnWidth,
    });
  }

  const rows = Math.ceil(shapes.length / columns);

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

/** Heights over width that placeholder tiles cycle through, so a masonry skeleton looks like a feed, not a table. */
const PLACEHOLDER_RATIOS = [1.3, 0.9, 1.6, 1.1, 0.75, 1.45, 1, 1.25];

export const placeholderShape = (index: number) => ({
  width: 1,
  height: PLACEHOLDER_RATIOS[(index * 3 + (index >> 2)) % PLACEHOLDER_RATIOS.length] ?? 1,
});

/** How many placeholders to put after `loaded` posts: the rest of the last row, then two more of columns. */
export function placeholderCount(loaded: number, style: GridStyle, columns: number): number {
  const restOfRow = style === "uniform" ? (columns - (loaded % columns)) % columns : 0;

  return restOfRow + 2 * columns;
}

/**
 * Where the loaded tiles end, in px from the top of the list: the bottom of the shortest column, which is the
 * first place a viewer would meet empty space. Zero with no tiles.
 */
export function contentEnd(tiles: readonly Tile[]): number {
  const bottoms = new Map<number, number>();

  for (const tile of tiles) {
    bottoms.set(tile.x, Math.max(bottoms.get(tile.x) ?? 0, tile.y + tile.height));
  }

  return bottoms.size === 0 ? 0 : Math.min(...bottoms.values());
}

/**
 * The `sizes` of a tile in the server's markup, before the browser has measured the list. The server cannot know
 * the screen, but the CSS grid it sends has a column rule the browser can evaluate: on a phone the tile is the
 * viewport less the page's padding, split into the columns that fit. A wide screen keeps one size (the one
 * `SERVER_WIDTH` gives), since a desktop's candidate is the same across the wide range. Without this a 360 px phone
 * at 2x picked the file made for a 248 px tile, which is not the one the measured 172 px tile asks for.
 */
export function serverTileSizes(density: number, wideTileWidth: number): string {
  const min = minTileWidth(density, true);
  const gap = gridGap(density, true);
  const pad = 32;
  const columnsAt = (width: number) => Math.max(2, Math.floor((width - pad + gap) / (min + gap)));
  const tile = (columns: number) => `calc((100vw - ${pad + gap * (columns - 1)}px) / ${columns})`;
  const most = columnsAt(NARROW_PX);
  const entries: string[] = [];

  for (let columns = most; columns > 2; columns--) {
    const from = columns * (min + gap) - gap + pad;

    entries.push(`(max-width: ${NARROW_PX}px) and (min-width: ${from}px) ${tile(columns)}`);
  }

  entries.push(`(max-width: ${NARROW_PX}px) ${tile(2)}`, `${Math.round(wideTileWidth)}px`);

  return entries.join(", ");
}
