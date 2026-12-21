import { type InfiniteData, type UseInfiniteQueryResult, useQuery } from "@tanstack/react-query";
import { useMatch } from "react-router";
import { type CSSProperties, lazy, Suspense, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { LuArrowUp, LuCircleAlert, LuRefreshCw } from "react-icons/lu";

import { useAccount, usePreferences } from "~/entities/account";
import { PostThumb } from "~/entities/post";
import { sourcesQuery, useHasCredential } from "~/entities/source";
import { useBlacklistFilter } from "~/features/blacklist";
import { useCardFavorites } from "~/features/favorites";
import { HoverPeek } from "~/features/hover-peek";
import { ShortcutsButton } from "~/features/shortcuts";
import { ErrorStateWatch, useFeedPageLoad, useRetryClick } from "~/shared/analytics";
import { ApiError, type PostCard, type PostPage, type PostTile } from "~/shared/api";
import { type BrowseParams, postHref } from "~/shared/lib/routes";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { mergeTagCounts } from "~/shared/lib/tag-counts";
import { describeError } from "~/shared/ui/components/describe-error";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { visitedPosts } from "~/shared/storage";
import { Button } from "~/shared/ui/primitives/button";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import {
  contentEnd,
  gridGap,
  gridMetrics,
  minTileWidth,
  NARROW_PX,
  placeholderCount,
  placeholderShape,
  placeTiles,
  serverTileSizes,
} from "../model/layout";
import { useGridCursor } from "../model/use-grid-cursor";
import { useGridStyle } from "../model/use-grid-style";
import { useNextPageTrigger } from "../model/use-next-page-trigger";
import { useScrollWindow } from "../model/use-scroll-window";
import { EmptyResults } from "./EmptyResults";
import { GridSkeleton } from "./GridSkeleton";
import { QuickActions } from "./QuickActions";
import { RefineStrip, RefineStripSkeleton } from "./RefineStrip";

/** How far past the viewport tiles stay mounted. The next page is asked for by `useNextPageTrigger`. */
const LOOKAHEAD_PX = 900;
/** The first tiles load their images at once: they are the ones on the first screen. */
const PRIORITY_TILES = 1;
/** What the server sends before hydration: a first screen's worth, in the CSS grid that `ServerGridStyle` describes. */
const SERVER_TILES = 10;
/** The position pill shows once the viewer has scrolled this far. */
const PILL_AFTER_PX = 700;
/** The end marker's rules only show on a list long enough to have a bottom worth marking. */
const END_RULES_AFTER = 12;

/** Read synchronously so the first render already has the final height; Back restores scroll against that height. */
function initialWidth(): number {
  return typeof window === "undefined" ? SERVER_WIDTH : Math.max(320, window.innerWidth - 32);
}

/** The width the server lays the grid out for; the browser measures its own right after hydration. */
const SERVER_WIDTH = 1280;

/**
 * Before the browser has measured the list, the server's markup is a CSS grid whose columns follow the same rule
 * as `gridMetrics` (as many as fit at the density's minimum tile width, two at least), so the tiles are where
 * hydration will put them and the page is readable from the first paint. A masonry grid, the default or kept in
 * this browser, hides it until then: `data-grid` is set on the root before the first paint.
 */
const serverGridClass = [
  "grid [grid-auto-rows:min-content]",
  "[grid-template-columns:repeat(auto-fill,minmax(min(var(--tile-min),calc((100%_-_var(--tile-gap))/2)),1fr))]",
  "gap-[var(--tile-gap)]",
  "max-[720px]:[grid-template-columns:repeat(auto-fill,minmax(min(var(--tile-min-narrow),calc((100%_-_var(--tile-gap-narrow))/2)),1fr))]",
  "max-[720px]:gap-[var(--tile-gap-narrow)]",
  "[[data-grid=masonry]_&]:invisible",
].join(" ");

/** The sizes `serverGridClass` reads: the density's minimum tile width and gap, for a wide screen and a narrow one. */
function serverGridVars(density: number): CSSProperties & Record<`--${string}`, string> {
  return {
    "--tile-min": `${minTileWidth(density)}px`,
    "--tile-gap": `${gridGap(density)}px`,
    "--tile-min-narrow": `${minTileWidth(density, true)}px`,
    "--tile-gap-narrow": `${gridGap(density, true)}px`,
  };
}

// Only shown when a Source asks for a key, and it brings the form library with it.
const KeyRequired = lazy(() =>
  import("~/features/source-keys/key-required").then((module) => ({ default: module.KeyRequired }))
);

const noopSubscribe = () => () => {};

/** False while the server's markup is being hydrated, so the first client render matches it. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

const NARROW = `(max-width: ${NARROW_PX}px)`;

function subscribeNarrow(notify: () => void) {
  const query = matchMedia(NARROW);

  query.addEventListener("change", notify);

  return () => query.removeEventListener("change", notify);
}

/** What the grid needs of a page: the Posts and how many the Blacklist hid. */
export type GridPage = Pick<PostPage, "items" | "hidden" | "tagCounts">;

/**
 * The grid of a feed. The caller owns the query, so a search and the For You feed share every bit of the layout:
 * `corner` adds a badge to a tile and `quickExtra` adds buttons to its hover row.
 */
export function PostGrid({
  search,
  sourceName,
  query,
  hrefFor,
  detailPattern = "/:source/posts/:postId",
  corner,
  quickExtra,
  empty,
}: {
  search: BrowseParams;
  sourceName: string;
  query: UseInfiniteQueryResult<InfiniteData<GridPage>>;
  /** The address of a tile: the route of the list the grid sits in, when it is not Browse. */
  hrefFor?: (post: PostTile) => string;
  /** The route of the detail opened over this grid, so its keys stay with the detail while it is open. */
  detailPattern?: string;
  corner?: (post: PostCard) => React.ReactNode;
  quickExtra?: (post: PostCard) => React.ReactNode;
  /** What to show when the feed has no Posts at all; a search shows its own refine hints by default. */
  empty?: React.ReactNode;
}) {
  const { preferences } = usePreferences();
  const [style] = useGridStyle();
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => matchMedia(NARROW).matches,
    () => false
  );
  const visited = useSyncExternalStore(
    visitedPosts.subscribe,
    visitedPosts.read,
    () => visitedPosts.empty
  );
  // The list only exists once the first page has arrived, so it is state, not a ref: measuring waits for it.
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const hydrated = useHydrated();
  const [measuredWidth, setWidth] = useState(initialWidth);
  const width = hydrated ? measuredWidth : SERVER_WIDTH;
  const [offsetTop, setOffsetTop] = useState(0);
  const view = useScrollWindow();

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

  const metrics = gridMetrics(width, preferences.density, narrow);
  const { posts, hidden } = useBlacklistFilter(query.data?.pages, search.source);
  const tagCounts = mergeTagCounts(query.data?.pages);
  const favorites = useCardFavorites();
  const { account } = useAccount();
  const hasKey = useHasCredential(search.source);
  const sources = useQuery(sourcesQuery);
  const canVote =
    sources.data?.items.find((item) => item.id === search.source)?.capabilities.includes("vote") ??
    false;
  // While the Source has more, placeholders continue the same grid after the last post: same columns, same gaps.
  const fillers =
    query.hasNextPage && !query.isFetchNextPageError
      ? placeholderCount(posts.length, style, metrics.columns)
      : 0;
  const withFillers = placeTiles(
    [
      ...posts,
      ...Array.from({ length: fillers }, (_, index) => placeholderShape(posts.length + index)),
    ],
    style,
    metrics
  );
  const placement = { tiles: withFillers.tiles.slice(0, posts.length), height: withFillers.height };
  // A post's detail renders over the grid through the route: the keys belong to it then.
  const detailOpen = useMatch(detailPattern) !== null;
  const hrefOf = (post: PostTile) => hrefFor?.(post) ?? postHref(post.id, search);
  const cursor = useGridCursor({
    posts,
    placement,
    offsetTop,
    hrefFor: hrefOf,
    enabled: !detailOpen,
    onFavorite: (postId) => {
      const post = posts.find((candidate) => candidate.id === postId);

      if (post) {
        void favorites.toggle(post);
      }
    },
  });
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const loaded = posts.length;
  useFeedPageLoad(search.source, query.data?.pages.length ?? 0, loaded);
  const trackNextPageRetry = useRetryClick(query.error, true);

  // The next page is asked for before the viewer reaches the end of the tiles; a page that arrives short (local
  // filtering) while the end is still near keeps the next one coming.
  useNextPageTrigger({
    list,
    contentEnd: contentEnd(placement.tiles),
    active: hasNextPage && !isFetchNextPageError,
    fetching: isFetchingNextPage,
    load: () => void fetchNextPage(),
  });

  const firstScreenRows = Math.ceil(view.height / (metrics.columnWidth + metrics.gap)) + 1;

  if (query.isPending) {
    return (
      <div>
        <RefineStripSkeleton />
        <GridSkeleton
          metrics={metrics}
          style={style}
          rows={firstScreenRows}
          label={m.grid_loading()}
          containerRef={setList}
        />
      </div>
    );
  }

  if (
    query.isLoadingError &&
    query.error instanceof ApiError &&
    query.error.code === "credentials_required"
  ) {
    return (
      <Suspense fallback={null}>
        <KeyRequired source={search.source} />
      </Suspense>
    );
  }

  if (query.isLoadingError) {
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
    return (
      <div>
        <RefineStripSkeleton />
        <GridSkeleton
          metrics={metrics}
          style={style}
          rows={firstScreenRows}
          label={m.grid_filtering()}
          containerRef={setList}
        />
      </div>
    );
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
    return empty ?? <EmptyResults search={search} />;
  }

  // The server's markup stays hidden until hydration, so it only carries one screen of tiles; the lookahead
  // joins in as soon as the browser has taken over, and a smaller page hydrates sooner.
  const ahead = hydrated ? LOOKAHEAD_PX : 0;
  const from = view.top - offsetTop - ahead;
  const to = view.top - offsetTop + view.height + 2 * ahead;
  const inView = withFillers.tiles.filter((tile) => tile.y + tile.height >= from && tile.y <= to);
  const serverSizes = hydrated ? undefined : serverTileSizes(preferences.density, metrics.columnWidth);
  const mounted = hydrated ? inView : inView.slice(0, SERVER_TILES);
  // How far down the list the viewer has seen: the number of tiles that start above the bottom of the view.
  const seen = placement.tiles.filter(
    (tile) => tile.y + offsetTop < view.top + view.height + 200
  ).length;
  const total = `${loaded}${hasNextPage ? "+" : ""}`;
  const pillOn = view.top > PILL_AFTER_PX;

  return (
    <div>
      <RefineStrip
        counts={tagCounts}
        posts={posts.length}
        search={search}
      />
      <HoverPeek
        posts={posts}
        enabled={preferences.hoverPeek}
      >
        <div
          ref={setList}
          role="list"
          aria-label={m.browse_heading()}
          className={cn("relative w-full", !hydrated && serverGridClass)}
          style={hydrated ? { height: placement.height } : serverGridVars(preferences.density)}
        >
          {mounted.map((tile) => {
            const post = posts[tile.index];

            if (!post) {
              return (
                <Skeleton
                  key={`placeholder-${tile.index}`}
                  aria-hidden
                  className={cn("rounded-lg", hydrated ? "absolute" : "aspect-square")}
                  style={hydrated ? { left: tile.x, top: tile.y, width: tile.width, height: tile.height } : undefined}
                />
              );
            }

            return (
              <div
                key={post.id}
                role="listitem"
                className={cn("min-h-0 min-w-0", hydrated ? "absolute" : "aspect-square")}
                style={
                  hydrated
                    ? { left: tile.x, top: tile.y, width: tile.width, height: tile.height }
                    : undefined
                }
              >
                <PostThumb
                  post={post}
                  search={search}
                  to={hrefOf(post)}
                  tileWidth={tile.width}
                  sizes={hydrated ? undefined : serverSizes}
                  priority={tile.index < PRIORITY_TILES}
                  cursor={post.id === cursor}
                  animateGifs={preferences.animateGifsOnHover}
                  visited={preferences.visitedMarks && visited.includes(post.id)}
                  corner={corner?.(post)}
                  quick={
                    <>
                      <QuickActions
                        post={post}
                        sourceName={sourceName}
                        favorite={favorites.isFavorite(post)}
                        onToggleFavorite={() => void favorites.toggle(post)}
                        canVote={canVote}
                        canAct={account !== null || (canVote && hasKey)}
                        vote={post.mine?.vote ?? 0}
                        signedIn={account !== null}
                      />
                      {quickExtra?.(post)}
                    </>
                  }
                />
              </div>
            );
          })}
        </div>
      </HoverPeek>
      <div
        data-testid="position-pill"
        data-on={pillOn}
        className={cn(
          "pointer-events-none fixed bottom-5 left-1/2 z-30 flex -translate-x-1/2 translate-y-3 items-center gap-0.5 rounded-full border border-border-strong bg-card p-[3px] opacity-0 shadow-[0_10px_30px_rgba(0,0,0,0.35)] transition-[opacity,transform] duration-200 ease-out-expo max-[720px]:bottom-[4.5rem] motion-reduce:transition-none",
          pillOn && "pointer-events-auto translate-y-0 opacity-100"
        )}
      >
        <span
          aria-label={m.grid_position({ shown: Math.min(seen, loaded), loaded })}
          className="px-2.5 font-mono text-[11.5px] text-subtle tabular-nums"
        >
          <b className="font-medium text-foreground">{Math.min(seen, loaded)}</b>
          {" / "}
          {total}
        </span>
        <span
          aria-hidden
          className="h-4 w-px bg-border"
        />
        <button
          type="button"
          tabIndex={pillOn ? 0 : -1}
          onClick={() => {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LuArrowUp size={12} />
          {m.grid_top()}
        </button>
        <ShortcutsButton className="flex h-7 min-w-7 items-center justify-center rounded-full px-2.5 text-xs text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      {isFetchNextPageError ? (
        <div
          role="alert"
          className="mx-auto flex max-w-md flex-col items-center gap-3 pt-10 pb-20 text-center max-[720px]:pb-32"
        >
          <ErrorStateWatch
            error={query.error}
            isNextPage
          />
          <p className="text-[13px] leading-normal text-balance text-muted-foreground">
            <LuCircleAlert
              aria-hidden
              className="mr-1.5 inline size-3.5 -translate-y-px align-middle text-destructive"
            />
            {describeError(query.error, sourceName)}
          </p>
          <Button
            variant="outline"
            disabled={isFetchingNextPage}
            data-attr="error-retry"
            onClick={() => {
              trackNextPageRetry();
              void fetchNextPage();
            }}
            className="pointer-coarse:h-11 pointer-coarse:px-4"
          >
            <LuRefreshCw
              aria-hidden
              data-icon="inline-start"
              className={cn(isFetchingNextPage && "animate-spin motion-reduce:animate-none")}
            />
            {m.grid_retry()}
          </Button>
        </div>
      ) : hasNextPage ? (
        <div
          role="status"
          aria-label={m.grid_loading_more()}
        />
      ) : (
        <div className="mt-9 flex items-center justify-center gap-3 font-mono text-[11.5px] text-subtle">
          {loaded > END_RULES_AFTER ? <span className="h-px w-16 bg-border" /> : null}
          <span>{m.grid_end_count({ count: loaded })}</span>
          {loaded > END_RULES_AFTER ? <span className="h-px w-16 bg-border" /> : null}
        </div>
      )}
    </div>
  );
}
