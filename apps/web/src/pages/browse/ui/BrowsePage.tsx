import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { Outlet } from "react-router";

import { sourcesQuery } from "@/entities/source";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { railPreference } from "@/shared/storage";
import { Button } from "@/shared/ui/primitives/button";
import { AppHeader } from "@/widgets/app-header";
import { BrowseRail } from "@/widgets/browse-rail";
import { PostGrid } from "@/widgets/post-grid";

const WIDE = "(min-width: 1024px)";

function subscribeWide(notify: () => void) {
  const query = matchMedia(WIDE);

  query.addEventListener("change", notify);

  return () => query.removeEventListener("change", notify);
}

/** Open on a wide screen unless it was closed on purpose; closed on a narrow one unless it was opened on purpose. */
function useRail() {
  const stored = useSyncExternalStore(railPreference.subscribe, railPreference.read, () => null);
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE).matches,
    () => true
  );
  const open = stored ?? wide;

  return { open, toggle: () => railPreference.write(!open) };
}

/** The grid stays mounted while a post's detail route renders over it through the Outlet. */
export function BrowsePage() {
  const search = useBrowseParams();
  const sources = useQuery(sourcesQuery);
  const rail = useRail();
  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? "Danbooru";

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />

      <div
        className={rail.open ? "lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6" : undefined}
      >
        {rail.open ? <BrowseRail search={search} /> : null}
        <main className="min-w-0 py-4">
          <div className="mb-3 flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={rail.open}
              onClick={rail.toggle}
            >
              {m.rail_toggle()}
            </Button>
            <h1 className="text-sm text-muted-foreground">
              {search.q ? m.browse_results_for({ query: search.q }) : m.browse_latest()}
            </h1>
          </div>
          <PostGrid
            // A new search is a new grid: its own scroll position, its own pages.
            key={`${search.source}:${search.raw}:${search.q}`}
            search={search}
            sourceName={sourceName}
          />
        </main>
      </div>

      <Outlet />
    </div>
  );
}
