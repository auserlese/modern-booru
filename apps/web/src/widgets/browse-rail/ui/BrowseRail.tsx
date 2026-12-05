import { lazy, Suspense } from "react";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import type { BrowseParams } from "~/shared/lib/routes";

// The rail is secondary to the grid and, on a phone, not even shown: its own chunk, hydrated once the grid's is done.
const RailBody = lazy(() => import("./RailBody"));

/**
 * The sidebar of the browse page: the Account's saved searches and Blacklist, then the tags on screen.
 * It stays mounted when closed so it can slide and fade (the wrapper animates its width, because a grid column list with `minmax()` cannot be animated); closed, it is inert and hidden from assistive technology.
 * `overflow-x-clip` hides the width it is squeezed out of without making a scroll container, which would end its stickiness.
 */
export function BrowseRail({
  search,
  open,
  followsScreen = false,
}: {
  search: BrowseParams;
  open: boolean;
  /** Nobody chose open or closed, so the screen does: the server cannot tell a phone, so CSS keeps it off a narrow one. */
  followsScreen?: boolean;
}) {
  return (
    <div
      inert={!open}
      aria-hidden={!open}
      className={cn(
        "min-w-0 lg:overflow-x-clip lg:transition-[width] lg:duration-300 lg:ease-out-expo motion-reduce:transition-none",
        open ? cn("lg:w-[260px]", followsScreen && "max-lg:hidden") : "lg:w-0 max-lg:hidden"
      )}
    >
      <aside
        aria-label={m.rail_label()}
        className={cn(
          "flex flex-col gap-5 border-b bg-background px-4 pt-4 pb-6 text-[13px] transition-opacity duration-200 motion-reduce:transition-none lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:w-[260px] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] lg:[scrollbar-color:var(--border-strong)_transparent] lg:border-r lg:border-b-0 lg:pr-3.5 lg:pb-10 lg:pl-4",
          !open && "opacity-0"
        )}
      >
        <Suspense fallback={null}>
          <RailBody search={search} />
        </Suspense>
      </aside>
    </div>
  );
}
