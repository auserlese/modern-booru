import { useQuery } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { Outlet, useNavigate, useSearchParams } from "react-router";

import { followTargetOf } from "@/entities/follow";
import { sourcesQuery } from "@/entities/source";
import { FollowButton } from "@/features/follow-button";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { browseHref, DEFAULT_SOURCE } from "@/shared/lib/routes";
import { useShortcuts } from "@/shared/lib/shortcuts/use-shortcuts";
import { lastSource, railPreference } from "@/shared/storage";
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

/**
 * Opening the plain address lands on the Source the visitor last chose. It only happens as the page opens:
 * choosing Danbooru afterwards is an in-app move, and the choice is remembered at that moment.
 */
function useOpenOnLastSource() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const plain = params.size === 0;

  useEffect(() => {
    const last = lastSource.read();

    if (plain && last && last !== DEFAULT_SOURCE) {
      void navigate(browseHref({ source: last }), { replace: true });
    }
    // Once, as the page opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The grid stays mounted while a post's detail route renders over it through the Outlet. */
export function BrowsePage() {
  const search = useBrowseParams();

  useOpenOnLastSource();

  const sources = useQuery(sourcesQuery);
  const rail = useRail();

  useShortcuts({
    rail: (event) => {
      event.preventDefault();
      rail.toggle();
    },
  });
  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? search.source;

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />

      <div className={rail.open ? "-mx-4 lg:grid lg:grid-cols-[260px_minmax(0,1fr)]" : undefined}>
        {rail.open ? <BrowseRail search={search} /> : null}
        <main className="min-w-0 px-4 py-4 lg:px-6 lg:py-5">
          <div className="mb-3 flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={rail.open}
              onClick={rail.toggle}
            >
              {m.rail_toggle()}
            </Button>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em] text-foreground">
              {search.q ? m.browse_results_for({ query: search.q }) : m.browse_latest()}
            </h1>
            <span className="ml-auto">
              <FollowButton
                target={followTargetOf(search.source, search.q, search.raw)}
                sourceName={sourceName}
              />
            </span>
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
