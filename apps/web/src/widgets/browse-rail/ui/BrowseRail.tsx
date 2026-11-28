import { BlacklistEditor } from "~/features/blacklist";
import { SavedSearches } from "~/features/saved-searches";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import type { BrowseParams } from "~/shared/lib/routes";

import { FilterPanel } from "./FilterPanel";
import { TagFacets } from "./TagFacets";

/**
 * The sidebar of the browse page: the Account's saved searches and Blacklist, then the filters and the tags on screen.
 * It stays mounted when closed so it can slide and fade (the wrapper animates its width, because a grid column list with `minmax()` cannot be animated); closed, it is inert and hidden from assistive technology.
 * `overflow-x-clip` hides the width it is squeezed out of without making a scroll container, which would end its stickiness.
 */
export function BrowseRail({ search, open }: { search: BrowseParams; open: boolean }) {
  return (
    <div
      inert={!open}
      aria-hidden={!open}
      className={cn(
        "min-w-0 lg:overflow-x-clip lg:transition-[width] lg:duration-300 lg:ease-out motion-reduce:transition-none",
        open ? "lg:w-[260px]" : "lg:w-0 max-lg:hidden"
      )}
    >
      <aside
        aria-label={m.rail_label()}
        className={cn(
          "flex flex-col gap-5 border-b bg-background px-4 pt-4 pb-6 text-[13px] transition-opacity duration-200 motion-reduce:transition-none lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:w-[260px] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] lg:[scrollbar-color:var(--border-strong)_transparent] lg:border-r lg:border-b-0 lg:pr-3.5 lg:pb-10 lg:pl-4",
          !open && "opacity-0"
        )}
      >
        <SavedSearches search={search} />
        <BlacklistEditor source={search.source} />
        {search.raw ? null : <FilterPanel search={search} />}
        {search.raw ? null : <TagFacets search={search} />}
      </aside>
    </div>
  );
}
