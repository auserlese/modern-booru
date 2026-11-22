export const GRID_GAP = 12;
const MIN_TILE_WIDTH = 190;
/** Tiles are portrait; a crop is what the grid trades for a stable, virtualizable row height. */
const TILE_ASPECT = 1.25;

export type GridLayout = {
  columns: number;
  tileWidth: number;
  tileHeight: number;
  rowHeight: number;
};

export function gridLayout(containerWidth: number): GridLayout {
  const columns = Math.max(
    2,
    Math.floor((containerWidth + GRID_GAP) / (MIN_TILE_WIDTH + GRID_GAP))
  );
  const tileWidth = (containerWidth - GRID_GAP * (columns - 1)) / columns;
  const tileHeight = tileWidth * TILE_ASPECT;

  return { columns, tileWidth, tileHeight, rowHeight: tileHeight + GRID_GAP };
}

/** Splits a flat list into the rows the virtualizer renders. */
export function toRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];

  for (let start = 0; start < items.length; start += columns) {
    rows.push(items.slice(start, start + columns));
  }

  return rows;
}
