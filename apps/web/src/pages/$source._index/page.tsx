import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { Outlet, type MetaFunction } from "react-router";

import { postsQuery } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import { useBlacklistFilter } from "~/features/blacklist";
import { routePrefetch } from "~/shared/api";
import { m } from "~/shared/i18n";
import { browseParamsFromUrl, useBrowseParams } from "~/shared/lib/browse-params";
import { pageMeta } from "~/shared/lib/page-meta";
import { browseHref, postHref } from "~/shared/lib/routes";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";
import { railPreference } from "~/shared/storage";
import { AppHeader } from "~/widgets/app-header";
import { BrowseRail } from "~/widgets/browse-rail";
import { PostGrid } from "~/widgets/post-grid";
import type { PostListContext } from "~/widgets/post-detail";

import { MainHead } from "./ui/MainHead";

/** The first page of the search, so the address answers with real posts instead of a spinner. */
const route = routePrefetch(async (client, { params, request }) => {
  const search = browseParamsFromUrl(request.url, params.source);

  if (search) {
    await client.prefetchInfiniteQuery({ ...postsQuery(search), pages: 1 });
  }
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta: MetaFunction = ({ location, params }) => {
  const q = new URLSearchParams(location.search).get("q");

  return pageMeta(q ? `${q} | ${m.nav_browse()}` : m.nav_browse(), {
    description: m.seo_browse_description({ source: params.source ?? "" }),
  });
};

const WIDE = "(min-width: 1024px)";

function subscribeWide(notify: () => void) {
  const query = matchMedia(WIDE);

  query.addEventListener("change", notify);

  return () => query.removeEventListener("change", notify);
}

/**
 * A wide screen opens the rail unless it was closed on purpose. A narrow one always starts closed, whatever was chosen
 * on a wide one, because an open rail there pushes the grid below the sidebar's lists.
 */
function useRail(searchKey: string) {
  const stored = useSyncExternalStore(railPreference.subscribe, railPreference.read, () => null);
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE).matches,
    () => true
  );
  // Open for the search it was opened on, so a new search closes it without an effect.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = wide ? (stored ?? true) : openedOn === searchKey;

  return {
    open,
    wide,
    close: () => setOpenedOn(null),
    followsScreen: wide && stored === null,
    toggle: () => (wide ? railPreference.write(!open) : setOpenedOn(open ? null : searchKey)),
  };
}

/** The grid stays mounted while a post's detail route renders over it through the Outlet. */
export default function BrowsePage() {
  const search = useBrowseParams();

  const sources = useQuery(sourcesQuery);
  const posts = useInfiniteQuery(postsQuery(search));
  const rail = useRail(`${search.source}:${search.raw}:${search.q}`);
  // The same filter the grid applies, so a neighbor is a tile that is actually on screen.
  const { posts: visible } = useBlacklistFilter(posts.data?.pages, search.source);
  const list: PostListContext = {
    ids: visible.map((post) => post.id),
    hrefFor: (postId) => postHref(postId, search),
    closeTo: browseHref(search),
    search,
  };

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

      <div className="-mx-4 lg:grid lg:grid-cols-[auto_minmax(0,1fr)]">
        <BrowseRail
          search={search}
          open={rail.open}
          followsScreen={rail.followsScreen}
          drawer={!rail.wide}
          onClose={rail.close}
        />
        <main className="min-w-0 px-4 py-4 lg:px-6 lg:py-5">
          <MainHead
            search={search}
            sourceName={sourceName}
            railOpen={rail.open}
            onToggleRail={rail.toggle}
          />
          <PostGrid
            // A new search is a new grid: its own scroll position, its own pages.
            key={`${search.source}:${search.raw}:${search.q}`}
            search={search}
            sourceName={sourceName}
            query={posts}
          />
        </main>
      </div>

      <Outlet context={list} />
    </div>
  );
}
