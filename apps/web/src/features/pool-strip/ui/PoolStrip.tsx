import { useEffect, useRef } from "react";
import { LuBan, LuPlay } from "react-icons/lu";

import { positionLabel, progressPercent } from "~/entities/pool";
import { ratingAttribute } from "~/shared/analytics";
import type { Rating } from "~/shared/api";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { Spinner } from "~/shared/ui/primitives/spinner";

export type PoolStripItem = {
  id: string;
  thumbUrl: string;
  rating: Rating | null;
  isVideo?: boolean;
  blacklisted?: boolean;
};

type PoolStripProps = {
  poolName: string;
  items: readonly PoolStripItem[];
  /** The composite Post id on screen. */
  currentId: string;
  /** The URL of a strip item (built by the caller). */
  hrefFor: (id: string) => string;
  /** Total posts in the pool including pages not loaded; falls back to items.length. */
  total: number;
  /** Index of the current Post in the loaded list. */
  index: number;
  loadingMore?: boolean;
};

/**
 * The pool navigation strip shown at the bottom of the Post detail dialog.
 *
 * - A thin progress bar, the pool name and a padded counter.
 * - A horizontally scrollable row of square thumbnails; the current one is highlighted and
 *   auto-scrolled into view.
 * - Each thumbnail links to its Post with the overlay state, so the detail dialog stays open.
 */
export function PoolStrip({
  poolName,
  items,
  currentId,
  hrefFor,
  total,
  index,
  loadingMore = false,
}: PoolStripProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const displayTotal = Math.max(total, items.length);
  const percent = progressPercent(index, displayTotal);

  useEffect(() => {
    const node = listRef.current?.querySelector(`[data-id="${currentId}"]`);

    if (!(node instanceof HTMLElement)) {
      return;
    }

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    node.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [currentId]);

  return (
    <nav
      aria-label={m.pool_strip_label()}
      className="border-t bg-background"
    >
      <div
        role="progressbar"
        aria-label={m.pool_progress()}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-0.5 bg-muted"
      >
        <div
          className="h-full bg-primary transition-[width] motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="flex h-6 items-center gap-3 px-4">
        <span className="min-w-0 truncate text-xs font-medium">{poolName}</span>
        <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
          {items.length > 0 ? positionLabel(index, displayTotal) : null}
        </span>
      </div>

      <ol
        ref={listRef}
        className="flex gap-2 overflow-x-auto px-4 py-1.5"
      >
        {items.map((item, at) => {
          const current = item.id === currentId;

          return (
            <li
              key={item.id}
              className="shrink-0"
            >
              <AppLink
                to={hrefFor(item.id)}
                state={{ overlay: true }}
                replace
                preventScrollReset
                data-id={item.id}
                aria-current={current ? "true" : undefined}
                aria-label={m.pool_strip_item({ n: at + 1 })}
                className="relative block size-14 overflow-hidden rounded-md border opacity-70 outline-none transition-opacity hover:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=true]:border-primary aria-[current=true]:opacity-100"
              >
                {item.blacklisted ? (
                  <span className="flex size-full flex-col items-center justify-center gap-1 bg-muted text-muted-foreground">
                    <LuBan size={16} />
                    <span className="text-[9px] uppercase tracking-[0.08em]">
                      {m.post_blacklisted_label()}
                    </span>
                  </span>
                ) : (
                  <>
                    <img
                      src={item.thumbUrl}
                      alt=""
                      loading="lazy"
                      {...ratingAttribute(item.rating)}
                      className="size-full object-cover"
                    />
                    {item.isVideo ? (
                      <span className="absolute top-1 left-1 inline-flex items-center gap-1 rounded-[2px] bg-black/70 px-[3px] py-[2px] text-[10px] text-white">
                        <LuPlay size={10} />
                      </span>
                    ) : null}
                  </>
                )}
              </AppLink>
            </li>
          );
        })}

        {loadingMore ? (
          <li className="flex size-14 shrink-0 items-center justify-center">
            <Spinner aria-label={m.grid_loading_more()} />
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
