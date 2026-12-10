import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Outlet, useMatches, useParams } from "react-router";

import { poolPostsQuery, poolQuery } from "~/entities/pool";
import { fallbackOf } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import { PoolStrip } from "~/features/pool-strip";
import { m } from "~/shared/i18n";
import {
  DEFAULT_SOURCE,
  isSourceId,
  poolPostHref,
  poolsHref,
  postIdFromRoute,
} from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { buttonVariants } from "~/shared/ui/primitives/button";
import { type PostListContext, PostDetailRoute } from "~/widgets/post-detail";
import type { MetaFunction } from "react-router";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

/** Posts still ahead when the next page of the Pool is asked for. */
const PREFETCH_AHEAD = 4;

/**
 * One Pool, over the Pools list. It hands the Post detail the Pool's own order, its strip of thumbnails as the
 * dialog's footer, and opens the first Post when the address names the Pool alone.
 */
/** The Pool and the first page of its Posts. */
const route = routePrefetch(async (client, { params }) => {
  const id = params.poolId ?? "";

  await Promise.all([
    client.prefetchQuery(poolQuery(id)),
    client.prefetchInfiniteQuery({ ...poolPostsQuery(id), pages: 1 }),
  ]);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta: MetaFunction = ({ params }) =>
  pageMeta(m.meta_pool({ id: params.poolId ?? "" }));

export default function PoolPage() {
  const { source: segment, poolId = "" } = useParams();
  const source = isSourceId(segment) ? segment : DEFAULT_SOURCE;
  // A layout cannot read its child's params from `useParams`; the deepest match says whether a Post of the Pool is open.
  const matches = useMatches();
  const nativePostId = matches[matches.length - 1]?.params.postId;
  const pool = useQuery(poolQuery(poolId));
  const posts = useInfiniteQuery(poolPostsQuery(poolId));
  const sources = useQuery(sourcesQuery);
  const items = posts.data?.pages.flatMap((page) => page.items) ?? [];
  const currentId = nativePostId ? postIdFromRoute(source, nativePostId) : null;
  const index = currentId ? items.findIndex((post) => post.id === currentId) : -1;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = posts;
  const sourceName = sources.data?.items.find((item) => item.id === source)?.name ?? source;
  const hrefFor = (id: string) => poolPostHref(source, poolId, id);

  useEffect(() => {
    // Ahead of the end of the loaded list, and for a shared link whose Post is still in a later page.
    if (
      currentId &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError &&
      (index === -1 || index >= items.length - PREFETCH_AHEAD)
    ) {
      void fetchNextPage();
    }
  }, [
    currentId,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    index,
    items.length,
    fetchNextPage,
  ]);

  const list: PostListContext = {
    ids: items.map((post) => post.id),
    hrefFor,
    closeTo: poolsHref(source),
    search: { source, q: "", raw: false },
    footer: (
      <PoolStrip
        poolName={pool.data?.name.replaceAll("_", " ") ?? m.pool_loading()}
        items={items.map((post) => ({
          id: post.id,
          thumbUrl: fallbackOf(post.renditions.thumb).url,
          rating: post.rating,
          isVideo: post.kind === "video",
          blacklisted: post.blacklistedBy !== null,
        }))}
        currentId={currentId ?? items[0]?.id ?? ""}
        hrefFor={hrefFor}
        total={pool.data?.postCount ?? items.length}
        index={Math.max(index, 0)}
        loadingMore={isFetchingNextPage}
      />
    ),
  };

  // A Post of the Pool is in the address: the child route renders the detail.
  if (currentId !== null) {
    return <Outlet context={list} />;
  }

  const first = items[0];

  if (first) {
    // The Pool alone in the address: its first Post opens in place, so a shared pool link needs no redirect.
    return (
      <PostDetailRoute
        postId={first.id}
        list={list}
      />
    );
  }

  // Over the Pools list while the Pool resolves, so the answer is never below the fold.
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-background/90 p-6 backdrop-blur-sm">
      {posts.isError || pool.isError ? (
        <ErrorState
          error={posts.error ?? pool.error}
          sourceName={sourceName}
          onRetry={() => {
            void posts.refetch();
            void pool.refetch();
          }}
        />
      ) : posts.isPending ? (
        <Spinner label={m.pool_loading()} />
      ) : (
        <>
          <EmptyState title={m.pool_empty()} />
          <AppLink
            to={poolsHref(source)}
            className={buttonVariants({ variant: "outline" })}
          >
            {m.pool_back()}
          </AppLink>
        </>
      )}
    </div>
  );
}
