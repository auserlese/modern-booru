import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState, lazy, Suspense } from "react";
import { Outlet, useSearchParams, type MetaFunction } from "react-router";

import { poolsQuery } from "~/entities/pool";
import { PostImage } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import { ApiError, type Pool } from "~/shared/api";
import { m } from "~/shared/i18n";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { isSourceId, poolHref } from "~/shared/lib/routes";
import { useDebounced } from "~/shared/lib/use-debounced";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Button } from "~/shared/ui/primitives/button";
import { Input } from "~/shared/ui/primitives/input";
import { AppHeader } from "~/widgets/app-header";
import { AppLink } from "~/shared/ui/components/app-link";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

/** A stable colour per name, for a pool that has no cover. */
function swatch(name: string): string {
  let hash = 0;

  for (const char of name) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360;
  }

  return `oklch(0.34 0.07 ${hash})`;
}

function PoolCard({ pool }: { pool: Pool }) {
  const name = pool.name.replaceAll("_", " ");

  return (
    <li className="min-w-0">
      <AppLink
        to={poolHref(pool.id, pool.source)}
        state={{ overlay: true }}
        aria-label={m.pools_open({ name })}
        className="group flex flex-col gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span
          className="relative block aspect-[4/3] overflow-hidden rounded-lg border"
          style={{ backgroundColor: swatch(pool.name) }}
        >
          {pool.cover ? (
            <PostImage
              postId={pool.cover.id}
              source={pool.cover.source}
              alt=""
              renditions={pool.cover.renditions.thumb}
              rating={pool.cover.rating}
              sizes="260px"
              className="size-full"
              imgClassName="size-full object-cover transition-transform duration-300 ease-out-expo group-hover:scale-[1.03] motion-reduce:transition-none"
            />
          ) : null}
          {pool.category ? (
            <span className="absolute top-2 left-2 rounded-xs bg-black/66 px-1.5 py-0.5 font-mono text-[10.5px] tracking-wider text-[#e8e6e0] uppercase backdrop-blur-[6px]">
              {pool.category === "series"
                ? m.pools_category_series()
                : m.pools_category_collection()}
            </span>
          ) : null}
        </span>
        <span className="flex flex-col gap-0.5 px-0.5">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="flex gap-2 font-mono text-xs text-muted-foreground">
            <span>{m.pools_count({ count: pool.postCount })}</span>
            {pool.creator ? (
              <span className="truncate">{m.pools_curator({ name: pool.creator })}</span>
            ) : null}
          </span>
        </span>
      </AppLink>
    </li>
  );
}

/** The Pools tab. One Pool's Posts open over it through the Outlet, the same detail view as everywhere else. */
/** The first page of the Pools the address asks for. */
const route = routePrefetch(async (client, { params, request }) => {
  const { source } = params;
  const name = new URL(request.url).searchParams.get("name") ?? "";

  if (isSourceId(source)) {
    await client.prefetchInfiniteQuery({ ...poolsQuery({ source, name }), pages: 1 });
  }
});

const KeyRequired = lazy(() =>
  import("~/features/source-keys/key-required").then((module) => ({ default: module.KeyRequired }))
);

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta: MetaFunction = ({ params }) =>
  pageMeta(m.nav_pools(), {
    description: m.seo_pools_description({ source: params.source ?? "" }),
  });

export default function PoolsPage() {
  const { source } = useBrowseParams();
  const [params, setParams] = useSearchParams();
  const urlName = params.get("name") ?? "";
  const [draft, setDraft] = useState(urlName);
  const name = useDebounced(draft, 300);
  const sources = useQuery(sourcesQuery);
  const info = sources.data?.items.find((item) => item.id === source);
  const sourceName = info?.name ?? source;
  const supported = info?.capabilities.includes("pools") ?? true;
  const pools = useInfiniteQuery({ ...poolsQuery({ source, name: urlName }), enabled: supported });

  useEffect(() => {
    if (name !== urlName) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);

          if (name) {
            next.set("name", name);
          } else {
            next.delete("name");
          }

          return next;
        },
        { replace: true }
      );
    }
  }, [name, urlName, setParams]);

  const items = pools.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="flex flex-col gap-4 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-medium">{m.pools_heading()}</h1>
          <span
            title={supported ? undefined : m.capability_unsupported({ source: sourceName })}
            className="ml-auto w-full max-w-xs"
          >
            <Input
              type="search"
              value={draft}
              disabled={!supported}
              aria-label={m.pools_search_label()}
              placeholder={m.pools_search_placeholder()}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
            />
          </span>
        </div>

        {!supported ? (
          <EmptyState
            title={m.pools_unsupported_title({ source: sourceName })}
            body={m.pools_unsupported_body({ source: sourceName })}
          />
        ) : pools.isPending ? (
          <Spinner label={m.pools_loading()} />
        ) : pools.isLoadingError &&
          pools.error instanceof ApiError &&
          pools.error.code === "credentials_required" ? (
          <Suspense fallback={null}>
            <KeyRequired source={source} />
          </Suspense>
        ) : pools.isLoadingError ? (
          <ErrorState
            error={pools.error}
            sourceName={sourceName}
            onRetry={() => void pools.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title={m.pools_none_title()}
            body={m.pools_none_body({ source: sourceName })}
          />
        ) : (
          <>
            <ul
              data-testid="pool-list"
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6"
            >
              {items.map((pool) => (
                <PoolCard
                  key={pool.id}
                  pool={pool}
                />
              ))}
            </ul>
            {pools.hasNextPage ? (
              <Button
                variant="outline"
                className="mx-auto"
                disabled={pools.isFetchingNextPage}
                onClick={() => void pools.fetchNextPage()}
              >
                {pools.isFetchNextPageError ? m.grid_retry_more() : m.pools_load_more()}
              </Button>
            ) : null}
          </>
        )}
      </main>
      <Outlet />
    </div>
  );
}
