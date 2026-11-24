import { useInfiniteQuery } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { usePreferences } from "@/entities/account";
import { HeartIcon, PostThumb, TileButton, postsQuery } from "@/entities/post";
import { useBlacklistFilter } from "@/features/blacklist";
import { useFavorites } from "@/features/favorites";
import { HoverPeek } from "@/features/hover-peek";
import { ShortcutsButton } from "@/features/shortcuts";
import { KeyRequired } from "@/features/source-keys";
import { ApiError } from "@/shared/api";
import type { BrowseParams } from "@/shared/lib/routes";
import { m } from "@/shared/i18n";
import { EmptyState } from "@/shared/ui/components/EmptyState";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { visitedPosts } from "@/shared/storage";
import { Button } from "@/shared/ui/primitives/button";

import { GRID_GAP, gridLayout, toRows } from "../model/layout";

/** Rows of tiles ahead of the viewport that trigger the next page. */
const PREFETCH_ROWS = 3;

/** Read synchronously so the first render already has the final height; Back restores scroll against that height. */
function initialWidth(): number {
  return Math.max(320, window.innerWidth - 32);
}

export function PostGrid({ search, sourceName }: { search: BrowseParams; sourceName: string }) {
  // The virtualizer is one stable object whose answers change; the compiler would cache the list height against it.
  "use no memo";

  const query = useInfiniteQuery(postsQuery(search));
  const { preferences } = usePreferences();
  const visited = useSyncExternalStore(
    visitedPosts.subscribe,
    visitedPosts.read,
    () => visitedPosts.empty
  );
  // The list only exists once the first page has arrived, so it is state, not a ref: measuring waits for it.
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(initialWidth);
  const [offsetTop, setOffsetTop] = useState(0);

  useLayoutEffect(() => {
    const element = list;

    if (!element) {
      return undefined;
    }

    const measure = () => {
      setWidth(element.clientWidth);
      setOffsetTop(element.getBoundingClientRect().top + window.scrollY);
    };

    measure();
    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [list]);

  const layout = gridLayout(width, preferences.density);
  const { posts, hidden } = useBlacklistFilter(query.data?.pages, search.source);
  const favorites = useFavorites(posts.map((post) => post.id));
  const rows = toRows(posts, layout.columns);
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => layout.rowHeight,
    overscan: 4,
    scrollMargin: offsetTop,
  });
  const items = virtualizer.getVirtualItems();
  const lastVisible = items.at(-1)?.index ?? -1;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;

  useEffect(() => {
    if (
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError &&
      lastVisible >= rows.length - PREFETCH_ROWS
    ) {
      void fetchNextPage();
    }
  }, [
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    lastVisible,
    rows.length,
    fetchNextPage,
  ]);

  // The row height changes with the width; the virtualizer caches measurements, so tell it.
  useEffect(() => {
    virtualizer.measure();
  }, [layout.rowHeight, virtualizer]);

  if (query.isPending) {
    return <Spinner label={m.grid_loading()} />;
  }

  if (query.error instanceof ApiError && query.error.code === "credentials_required") {
    return <KeyRequired source={search.source} />;
  }

  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        sourceName={sourceName}
        onRetry={() => void query.refetch()}
      />
    );
  }

  // Local filtering can leave a page empty while the Source has more: keep loading rather than call it empty.
  if (posts.length === 0 && (hasNextPage || isFetchingNextPage)) {
    return <Spinner label={m.grid_filtering()} />;
  }

  if (posts.length === 0 && hidden > 0) {
    return (
      <EmptyState
        title={m.grid_all_hidden_title()}
        body={m.grid_all_hidden_body()}
      />
    );
  }

  if (posts.length === 0) {
    return (
      <EmptyState
        title={m.grid_empty_title()}
        body={m.grid_empty_body()}
      />
    );
  }

  const applied = query.data.pages[0]?.applied;

  return (
    <div>
      {applied && search.q.trim() !== "" ? (
        <p
          data-testid="applied-query"
          className="mb-3 font-mono text-xs text-muted-foreground"
        >
          {applied.raw
            ? m.grid_applied_raw({ source: sourceName, query: applied.upstream })
            : m.grid_applied_upstream({
                source: sourceName,
                query: applied.upstream || m.grid_applied_latest(),
              })}
          {applied.local.length > 0
            ? ` \u00b7 ${m.grid_applied_local({ terms: applied.local.join(" ") })}`
            : ""}
        </p>
      ) : null}
      {hidden > 0 ? (
        <p
          data-testid="hidden-count"
          className="mb-3 text-xs text-muted-foreground"
        >
          {m.grid_hidden({ count: hidden })}
        </p>
      ) : null}
      <HoverPeek
        posts={posts}
        enabled={preferences.hoverPeek}
      >
        <div
          ref={setList}
          role="list"
          aria-label={m.browse_heading()}
          className="relative w-full"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {items.map((virtualRow) => (
            <div
              key={virtualRow.key}
              role="presentation"
              className="absolute top-0 left-0 grid w-full"
              style={{
                height: layout.tileHeight,
                gap: GRID_GAP,
                gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                gridTemplateRows: "minmax(0, 1fr)",
                transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
              }}
            >
              {rows[virtualRow.index]?.map((post) => (
                <div
                  key={post.id}
                  role="listitem"
                  className="h-full min-h-0 min-w-0"
                >
                  <PostThumb
                    post={post}
                    search={search}
                    tileWidth={layout.tileWidth}
                    animateGifs={preferences.animateGifsOnHover}
                    visited={preferences.visitedMarks && visited.includes(post.id)}
                    corner={
                      <TileButton
                        label={
                          favorites.isFavorite(post.id) ? m.favorite_remove() : m.favorite_add()
                        }
                        pressed={favorites.isFavorite(post.id)}
                        onClick={() => void favorites.toggle(post.id)}
                      >
                        <HeartIcon filled={favorites.isFavorite(post.id)} />
                      </TileButton>
                    }
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </HoverPeek>
      <div
        data-testid="position-pill"
        className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-background/90 py-1 pr-1 pl-3 font-mono text-xs shadow-lg backdrop-blur"
      >
        <span
          aria-live="off"
          className="tabular-nums"
        >
          {m.grid_position({
            shown: Math.min(posts.length, (lastVisible + 1) * layout.columns),
            loaded: posts.length,
          })}
        </span>
        <ShortcutsButton className="inline-flex size-6 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      <div className="py-8 text-center text-muted-foreground">
        {isFetchNextPageError ? (
          <Button
            variant="outline"
            onClick={() => void fetchNextPage()}
          >
            {m.grid_retry_more()}
          </Button>
        ) : hasNextPage ? (
          <Spinner label={m.grid_loading_more()} />
        ) : (
          m.grid_end()
        )}
      </div>
    </div>
  );
}
