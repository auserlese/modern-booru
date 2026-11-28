import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { Outlet } from "react-router";

import { postsQuery } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import { useBlacklistFilter } from "~/features/blacklist";
import { TopProgress } from "~/features/top-progress";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { browseHref, postHref } from "~/shared/lib/routes";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";
import { railPreference } from "~/shared/storage";
import { AppHeader } from "~/widgets/app-header";
import { BrowseRail } from "~/widgets/browse-rail";
import { PostGrid } from "~/widgets/post-grid";
import type { PostListContext } from "~/widgets/post-detail";

import { MainHead } from "./ui/MainHead";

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
export default function BrowsePage() {
  const search = useBrowseParams();

  const sources = useQuery(sourcesQuery);
  const posts = useInfiniteQuery(postsQuery(search));
  const rail = useRail();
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
      <TopProgress pending={posts.isFetchingNextPage} />
      <AppHeader />

      <div
        className="-mx-4 lg:grid lg:grid-cols-[auto_minmax(0,1fr)]"
      >
        <BrowseRail
          search={search}
          open={rail.open}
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
