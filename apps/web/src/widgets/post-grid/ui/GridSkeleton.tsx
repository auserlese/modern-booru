import { cn } from "~/shared/lib/cn";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { type Metrics, placeholderShape, placeTiles } from "../model/layout";
import type { GridStyle } from "~/shared/storage";

/**
 * Placeholder tiles laid out by the grid's own metrics, so the real tiles take their places without the page
 * jumping. `rows` counts rows of columns in the current style.
 */
export function GridSkeleton({
  metrics,
  style,
  rows,
  label,
  className,
  containerRef,
}: {
  metrics: Metrics;
  style: GridStyle;
  rows: number;
  label: string;
  className?: string;
  containerRef?: React.Ref<HTMLDivElement>;
}) {
  const shapes = Array.from({ length: metrics.columns * rows }, (_, index) => placeholderShape(index));
  const placement = placeTiles(shapes, style, metrics);

  return (
    <div
      ref={containerRef}
      role="status"
      aria-label={label}
      aria-busy
      className={cn("relative w-full", className)}
      style={{ height: placement.height }}
    >
      {placement.tiles.map((tile) => (
        <Skeleton
          key={tile.index}
          aria-hidden
          className="absolute rounded-lg"
          style={{ left: tile.x, top: tile.y, width: tile.width, height: tile.height }}
        />
      ))}
    </div>
  );
}
