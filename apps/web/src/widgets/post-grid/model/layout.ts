export const GRID_GAP = 6;
/** The density setting (1 to 10) as the narrowest a tile may be: 1 is large (330 px), 7 is the old 190 px, 10 is small. */
export const minTileWidth = (density: number) => 330 - (density - 1) * 23;
export const DEFAULT_DENSITY = 7;
/** Tiles are square, as in the design; a crop is what the grid trades for a stable, virtualizable row height. */
const TILE_ASPECT = 1;

export type GridLayout = {
  columns: number;
  tileWidth: number;
  tileHeight: number;
  rowHeight: number;
};

export function gridLayout(containerWidth: number, density: number = DEFAULT_DENSITY): GridLayout {
  const minTile = minTileWidth(density);
  const columns = Math.max(2, Math.floor((containerWidth + GRID_GAP) / (minTile + GRID_GAP)));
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
