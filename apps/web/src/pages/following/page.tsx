import { sumBy } from "es-toolkit";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { LuLayers, LuTag } from "react-icons/lu";
import { Outlet, useLocation } from "react-router";

import { useAccount, usePreferences } from "~/entities/account";
import {
  feedKey,
  feedQuery,
  feedSummaryQuery,
  followsKey,
  followsQuery,
  useDeleteFollow,
  useMarkFeedSeen,
  useMarkFeedSeenAll,
} from "~/entities/follow";
import { PostThumb } from "~/entities/post";
import { sourcesQuery } from "~/entities/source";
import type { FeedItem, FeedPage, Follow } from "~/shared/api";
import { m } from "~/shared/i18n";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { withReturnTo } from "~/shared/lib/return-to";
import { browseHref, DEFAULT_SOURCE, followingPostHref } from "~/shared/lib/routes";
import { visitedPosts } from "~/shared/storage";
import { describeError } from "~/shared/ui/components/describe-error";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { FeatureIntro, type IntroPoint } from "~/shared/ui/components/FeatureIntro";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";
import { AppHeader } from "~/widgets/app-header";
import type { PostListContext } from "~/widgets/post-detail";
import { AppLink } from "~/shared/ui/components/app-link";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

const stateText = (follow: Follow, sourceName: string) =>
  ({
    pending: m.following_state_pending(),
    ok: m.following_state_ok(),
    failed: m.following_state_failed(),
    needs_credentials: m.following_state_needs_credentials({ source: sourceName }),
  })[follow.state];

const kindText = (follow: Follow) =>
  follow.kind === "tag"
    ? m.following_tag_kind()
    : follow.raw
      ? m.following_raw_kind()
      : m.following_search_kind();

function Manage({
  follows,
  sourceName,
}: {
  follows: Follow[];
  sourceName: (id: string) => string;
}) {
  const client = useQueryClient();
  const deleteFollow = useDeleteFollow();
  const [error, setError] = useState<string | null>(null);

  const remove = async (follow: Follow) => {
    setError(null);

    try {
      await deleteFollow.mutateAsync(follow.id);
      await Promise.all([
        client.invalidateQueries({ queryKey: followsKey }),
        client.invalidateQueries({ queryKey: feedKey }),
      ]);
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  };

  return (
    <section
      aria-label={m.following_manage_title()}
      className="rounded-lg border bg-card p-3"
    >
      <ul
        data-testid="follow-list"
        className="flex flex-col divide-y"
      >
        {follows.map((follow) => (
          <li
            key={follow.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
          >
            <span className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
              {sourceName(follow.source)} / {kindText(follow)}
            </span>
            <span className="min-w-0 flex-1 font-medium break-words">{follow.q}</span>
            <span className="text-xs text-muted-foreground">
              {stateText(follow, sourceName(follow.source))}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={m.following_unfollow({ name: follow.q })}
              onClick={() => void remove(follow)}
            >
              {m.following_unfollow_button()}
            </Button>
          </li>
        ))}
      </ul>
      {error ? (
        <p
          role="alert"
          className="mt-2 text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}

const points = (): IntroPoint[] => [
  { icon: LuTag, text: m.following_point_what() },
  { icon: LuLayers, text: m.following_point_boards() },
];

function SignedOutIntro() {
  const location = useLocation();

  return (
    <FeatureIntro
      showcase="following"
      alt={m.following_intro_alt()}
      title={m.following_intro_title()}
      body={m.following_intro_body()}
      points={points()}
    >
      <div className="flex flex-wrap gap-2">
        <AppLink
          to={withReturnTo("/register", location)}
          className={buttonVariants({ size: "lg", className: "px-4" })}
        >
          {m.intro_create_account()}
        </AppLink>
        <AppLink
          to={withReturnTo("/login", location)}
          className={buttonVariants({ size: "lg", variant: "ghost", className: "px-4" })}
        >
          {m.user_login()}
        </AppLink>
      </div>
    </FeatureIntro>
  );
}

function NoFollowsIntro({ sourceName }: { sourceName: (id: string) => string }) {
  const { source } = useBrowseParams();

  return (
    <FeatureIntro
      showcase="following"
      alt={m.following_intro_alt()}
      title={m.following_none_title()}
      body={m.following_none_body()}
      points={points()}
    >
      <div className="flex flex-wrap gap-2">
        <AppLink
          to={browseHref({ source })}
          className={buttonVariants({ size: "lg", className: "px-4" })}
        >
          {m.following_none_browse({ source: sourceName(source) })}
        </AppLink>
      </div>
    </FeatureIntro>
  );
}

/** The follows, the unseen count and the first page of the feed. */
const route = routePrefetch(async (client) => {
  await Promise.all([
    client.prefetchQuery(followsQuery),
    client.prefetchQuery(feedSummaryQuery),
    client.prefetchInfiniteQuery({ ...feedQuery, pages: 1 }),
  ]);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.nav_following(), { noindex: true });

/** The Following tab: what the Account's follows found, newest first across every Source. */
export default function FollowingPage() {
  const { account, isPending } = useAccount();
  const client = useQueryClient();
  const markFeedSeen = useMarkFeedSeen();
  const markFeedSeenAll = useMarkFeedSeenAll();
  const { preferences } = usePreferences();
  const signedIn = account !== null;
  const sources = useQuery(sourcesQuery);
  const follows = useQuery({ ...followsQuery, enabled: signedIn });
  const summary = useQuery({ ...feedSummaryQuery, enabled: signedIn });
  const feed = useInfiniteQuery({ ...feedQuery, enabled: signedIn });
  const [managing, setManaging] = useState(false);
  const visited = useSyncExternalStore(
    visitedPosts.subscribe,
    visitedPosts.read,
    () => visitedPosts.empty
  );
  const sourceName = (id: string) => sources.data?.items.find((item) => item.id === id)?.name ?? id;
  const items: FeedItem[] = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const list: PostListContext = {
    ids: items.map((item) => item.post.id),
    hrefFor: followingPostHref,
    closeTo: "/following",
    search: { source: DEFAULT_SOURCE, q: "", raw: false },
  };
  const hidden = feed.data ? sumBy(feed.data.pages, (page) => page.hidden) : 0;
  const followCount = follows.data?.items.length ?? 0;
  const newCount = summary.data?.newCount ?? 0;

  const markSeen = (postId: string) => {
    // The tile stops saying "new" at once; the request and the badge count follow.
    client.setQueryData(feedQuery.queryKey, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page: FeedPage) => ({
              ...page,
              items: page.items.map((item) =>
                item.post.id === postId ? { ...item, new: false } : item
              ),
            })),
          }
        : data
    );
    markFeedSeen.mutate([postId]);
  };

  const markAll = () => markFeedSeenAll.mutateAsync();

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="flex flex-col gap-4 py-4">
        {isPending ? (
          <Spinner label={m.following_loading()} />
        ) : !signedIn ? (
          <SignedOutIntro />
        ) : follows.isSuccess && followCount === 0 ? (
          <NoFollowsIntro sourceName={sourceName} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-medium">{m.following_title()}</h1>
              <span
                data-testid="following-count"
                className="font-mono text-xs text-muted-foreground"
              >
                {newCount > 0
                  ? m.following_head_new({ count: newCount > 99 ? "99+" : newCount })
                  : m.following_head_none_new()}
                {" · "}
                {m.following_head_follows({ count: followCount })}
              </span>
              <span className="ml-auto flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={newCount === 0}
                  onClick={() => void markAll()}
                >
                  {m.following_mark_all()}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-pressed={managing}
                  disabled={followCount === 0}
                  onClick={() => {
                    setManaging(!managing);
                  }}
                >
                  {m.following_manage()}
                </Button>
              </span>
            </div>

            {managing && follows.data ? (
              <Manage
                follows={follows.data.items}
                sourceName={sourceName}
              />
            ) : null}

            {follows.isPending || feed.isPending ? (
              <Spinner label={m.following_loading()} />
            ) : feed.isError ? (
              <ErrorState
                error={feed.error}
                sourceName="Unibooru"
                onRetry={() => void feed.refetch()}
              />
            ) : (
              <>
                {hidden > 0 ? (
                  <p
                    data-testid="hidden-count"
                    className="text-xs text-muted-foreground"
                  >
                    {m.following_hidden({ count: hidden })}
                  </p>
                ) : null}
                {items.length === 0 && !feed.hasNextPage ? (
                  <EmptyState
                    title={m.following_nothing_new_title()}
                    body={m.following_nothing_new_body()}
                  />
                ) : (
                  <ul
                    data-testid="feed"
                    className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6"
                  >
                    {items.map((item) => (
                      <li
                        key={item.post.id}
                        className="aspect-square min-w-0"
                      >
                        <PostThumb
                          post={item.post}
                          search={{ source: item.post.source, q: "", raw: false }}
                          to={followingPostHref(item.post.id)}
                          tileWidth={240}
                          isNew={item.new}
                          visited={preferences.visitedMarks && visited.includes(item.post.id)}
                          onOpen={() => {
                            markSeen(item.post.id);
                          }}
                          corner={
                            <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-background/85 px-2 py-0.5 font-mono text-[10px] backdrop-blur">
                              {sourceName(item.post.source)}
                            </span>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {feed.hasNextPage ? (
                  <Button
                    variant="outline"
                    className="mx-auto"
                    disabled={feed.isFetchingNextPage}
                    onClick={() => void feed.fetchNextPage()}
                  >
                    {m.following_load_more()}
                  </Button>
                ) : null}
              </>
            )}
          </>
        )}
      </main>
      <Outlet context={list} />
    </div>
  );
}
