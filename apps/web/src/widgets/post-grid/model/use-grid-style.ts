import { useSyncExternalStore } from "react";

import { DEFAULT_GRID_STYLE, type GridStyle, gridStyle } from "~/shared/storage";

/** The grid style the viewer chose, and the way to change it. Shared by the main head's switch and the grid. */
export function useGridStyle(): [GridStyle, (next: GridStyle) => void] {
  const stored = useSyncExternalStore(gridStyle.subscribe, gridStyle.read, () => null);

  return [stored ?? DEFAULT_GRID_STYLE, gridStyle.write];
}
