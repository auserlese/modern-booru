import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useSyncExternalStore } from "react";
import { LuHeart, LuRefreshCw, LuTags, LuThumbsDown } from "react-icons/lu";
import { Outlet, useLocation } from "react-router";

import { useAccount } from "~/entities/account";
import { quickButtonClass } from "~/entities/post";
import { useVote } from "~/entities/post-action";
import { sourcesQuery } from "~/entities/source";
import {
  forYouQuery,
  tasteKey,
  tasteQuery,
  useForYouSession,
  useSeenReporting,
} from "~/entities/taste";
import type { PostTile, SourceId, TasteProfile, VoteReason } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { withReturnTo } from "~/shared/lib/return-to";
import { browseHref, forYouHref, forYouPostHref, historySetupHref } from "~/shared/lib/routes";
import { localFavorites } from "~/shared/storage";
import { AppLink } from "~/shared/ui/components/app-link";
import { FeatureIntro, type IntroPoint } from "~/shared/ui/components/FeatureIntro";
import { ViewSwitch } from "~/shared/ui/components/ViewSwitch";
import { GridDensityControl } from "~/features/grid-density";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";
import { AppHeader } from "~/widgets/app-header";
import type { PostListContext } from "~/widgets/post-detail";
import { PostGrid, useGridStyle } from "~/widgets/post-grid";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";
import { isSourceId } from "~/shared/lib/routes";

/** Hearts it takes before For You ranks anything on a Source. */
const HEARTS_TO_START = 5;

const points = (): IntroPoint[] => [
  { icon: LuHeart, text: m.for_you_point_learn() },
  { icon: LuTags, text: m.for_you_point_why() },
  { icon: LuThumbsDown, text: m.for_you_point_steer() },
];

function SignedOutIntro() {
  const location = useLocation();
  const hearted = useSyncExternalStore(
    localFavorites.subscribe,
    localFavorites.read,
    () => localFavorites.empty
  ).length;

  return (
    <FeatureIntro
      showcase="for-you"
      alt={m.for_you_intro_alt()}
      title={m.for_you_intro_title()}
      body={m.for_you_intro_body()}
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
      {hearted > 0 ? (
        <p className="text-[13px] text-subtle">{m.for_you_intro_local({ count: hearted })}</p>
      ) : null}
    </FeatureIntro>
  );
}

/** The hearts given so far against the ones For You needs, drawn as the hearts themselves. */
function HeartProgress({ have }: { have: number }) {
  const label = m.for_you_start_progress({ have, count: HEARTS_TO_START });

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={HEARTS_TO_START}
      aria-valuenow={have}
      className="flex items-center gap-3"
    >
      <span className="flex gap-1.5">
        {Array.from({ length: HEARTS_TO_START }, (_, index) => (
          <LuHeart
            key={index}
            aria-hidden
            className={index < have ? "size-5 fill-primary text-primary" : "size-5 text-border-strong"}
          />
        ))}
      </span>
      <span className="font-mono text-[12.5px] text-muted-foreground">{label}</span>
    </div>
  );
}

function StartIntro({ have, source, sourceName }: { have: number; source: SourceId; sourceName: string }) {
  const left = Math.max(HEARTS_TO_START - have, 1);

  return (
    <FeatureIntro
      showcase="for-you"
      alt={m.for_you_intro_alt()}
      title={
        have === 0
          ? m.for_you_start_title({ count: left, source: sourceName })
          : m.for_you_start_more_title({ count: left, source: sourceName })
      }
      body={m.for_you_start_body({ source: sourceName })}
    >
      <HeartProgress have={Math.min(have, HEARTS_TO_START)} />
      <div className="flex flex-wrap gap-2">
        <AppLink
          to={browseHref({ source })}
          className={buttonVariants({ size: "lg", className: "px-4" })}
        >
          {m.for_you_start_browse({ source: sourceName })}
        </AppLink>
        <AppLink
          to={historySetupHref(source)}
          className={buttonVariants({ size: "lg", variant: "ghost", className: "px-4" })}
        >
          {m.for_you_start_import({ source: sourceName })}
        </AppLink>
      </div>
    </FeatureIntro>
  );
}

function Leanings({ taste }: { taste: TasteProfile }) {
  const groups = [
    { label: m.for_you_likes_label(), tags: taste.likes.slice(0, 8), tone: "text-foreground" },
    {
      label: m.for_you_dislikes_label(),
      tags: taste.dislikes.slice(0, 5),
      tone: "text-subtle line-through",
    },
  ].filter((group) => group.tags.length > 0);

  return groups.length === 0 ? null : (
    <div
      data-testid="taste"
      className="mb-4 flex flex-col gap-1.5 text-xs"
    >
      {groups.map((group) => (
        <p
          key={group.label}
          className="flex flex-wrap items-center gap-x-2 gap-y-1"
        >
          <span className="text-muted-foreground">{group.label}</span>
          {group.tags.map((tag) => (
            <span
              key={tag.name}
              className={`rounded-full border px-2 py-0.5 ${group.tone}`}
            >
              {tagLabel(tag.name)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

type Why = Record<string, { because: string[]; explore: boolean }>;

function reasonBadge(why: Why, post: PostTile) {
  const reason = why[post.id];

  return reason ? <ReasonBadge reason={reason} /> : null;
}

function ReasonBadge({ reason }: { reason: Why[string] }) {
  return (
    <span
      title={
        reason.explore
          ? m.for_you_explore()
          : m.for_you_because({ tags: reason.because.map(tagLabel).join(", ") })
      }
      className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-background/85 px-2 py-0.5 text-[11px] backdrop-blur"
    >
      {reason.explore ? m.for_you_explore() : reason.because.map(tagLabel).join(" · ")}
    </span>
  );
}

const dislikeButton = (post: PostTile, dismiss: (id: string) => void) => (
  <Dislike
    post={post}
    onDislike={() => {
      dismiss(post.id);
    }}
  />
);

/** One button for "not for me", with the reason as a choice: only "not my taste" teaches the feed, "low quality" just hides the Post. */
function Dislike({ post, onDislike }: { post: PostTile; onDislike: () => void }) {
  const vote = useVote(post.id, "for_you");
  const choose = (reason: VoteReason) => {
    vote.mutate({ value: -1, reason });
    onDislike();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={m.for_you_dislike()}
        title={m.for_you_dislike()}
        className={quickButtonClass}
      >
        <LuThumbsDown size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          className="flex-col items-start gap-0"
          onClick={() => {
            choose("taste");
          }}
        >
          <span>{m.for_you_dislike_taste()}</span>
          <span className="text-xs text-muted-foreground">{m.for_you_dislike_taste_hint()}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="flex-col items-start gap-0"
          onClick={() => {
            choose("quality");
          }}
        >
          <span>{m.for_you_dislike_quality()}</span>
          <span className="text-xs text-muted-foreground">{m.for_you_dislike_quality_hint()}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** For You: the browse grid on the chosen Source, ranked by what the Account favorited and voted, with the tags behind each pick. */
/** The taste summary. The feed itself starts from a seed the browser draws, so it cannot be asked for early. */
const route = routePrefetch(async (client, { params }) => {
  if (isSourceId(params.source)) {
    await client.prefetchQuery(tasteQuery(params.source));
  }
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.nav_for_you(), { noindex: true });

export default function ForYouPage() {
  const { account, isPending } = useAccount();
  const client = useQueryClient();
  const search = useBrowseParams();
  const [style, setStyle] = useGridStyle();
  const signedIn = account !== null;
  const gridRef = useRef<HTMLDivElement>(null);
  const { seed, dismissed, dismiss, restart } = useForYouSession(search.source);
  const sources = useQuery(sourcesQuery);
  const taste = useQuery({ ...tasteQuery(search.source), enabled: signedIn });
  const feed = useInfiniteQuery({
    ...forYouQuery(search.source, seed),
    enabled: signedIn,
    select: (data) => ({
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        items: page.items.filter((post) => !dismissed.has(post.id)),
      })),
    }),
  });
  const feedShown = signedIn && (feed.data?.pages[0]?.ready ?? false);

  useSeenReporting(gridRef, search.source, feedShown);

  const sourceName =
    sources.data?.items.find((item) => item.id === search.source)?.name ?? search.source;
  const why: Why = {};

  for (const page of feed.data?.pages ?? []) {
    Object.assign(why, page.why);
  }

  const ready = feed.data?.pages[0]?.ready ?? true;
  const posts = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const loaded = posts.length;
  // The feed itself is the list behind a Post: its seed and dismissed set stay put while the detail is open.
  const list: PostListContext = {
    ids: posts.map((post) => post.id),
    hrefFor: (postId) => forYouPostHref(search.source, postId),
    closeTo: forYouHref(search.source),
    search: { source: search.source, q: "", raw: false },
  };

  const refresh = () => {
    restart();
    void client.invalidateQueries({ queryKey: tasteKey });
  };

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <div className="-mx-4">
        <main className="min-w-0 px-4 py-4 lg:px-6 lg:py-5">
          {isPending ? (
            <Spinner label={m.for_you_loading()} />
          ) : !signedIn ? (
            <SignedOutIntro />
          ) : !ready ? (
            <StartIntro
              have={taste.data?.liked ?? 0}
              source={search.source}
              sourceName={sourceName}
            />
          ) : (
            <>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h1 className="min-w-0 truncate text-[22px] leading-[1.2] font-semibold tracking-[-0.01em] text-foreground">
                    {m.for_you_title()}
                  </h1>
                  {feed.isSuccess ? (
                    <p className="text-[12.5px] text-subtle">
                      <span className="font-mono text-muted-foreground">
                        {loaded}
                        {feed.hasNextPage ? "+" : ""}
                      </span>{" "}
                      {m.for_you_on_source({ source: sourceName })}
                    </p>
                  ) : null}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    aria-label={m.for_you_refresh()}
                    disabled={feed.isFetching}
                    onClick={refresh}
                    className="h-[34px] gap-1.5 rounded-lg bg-card px-3 text-[12.5px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <LuRefreshCw
                      size={14}
                      className={
                        feed.isFetching ? "animate-spin motion-reduce:animate-none" : undefined
                      }
                    />
                    <span className="max-[720px]:hidden">{m.for_you_refresh()}</span>
                  </Button>
                  <ViewSwitch
                    value={style}
                    onChange={setStyle}
                  >
                    <GridDensityControl />
                  </ViewSwitch>
                </div>
              </div>
              {taste.data?.ready ? <Leanings taste={taste.data} /> : null}
              <div
                ref={gridRef}
                className="contents"
              >
                <PostGrid
                  key={`${search.source}:${seed}`}
                  search={{ source: search.source, q: "", raw: false }}
                  sourceName={sourceName}
                  query={feed}
                  hrefFor={(post) => forYouPostHref(search.source, post.id)}
                  detailPattern="/:source/for-you/posts/:postId"
                  empty={
                    <EmptyState
                      title={m.for_you_empty_title()}
                      body={m.for_you_empty_body()}
                    />
                  }
                  corner={(post) => reasonBadge(why, post)}
                  quickExtra={(post) => dislikeButton(post, dismiss)}
                />
              </div>
            </>
          )}
        </main>
      </div>
      <Outlet context={list} />
    </div>
  );
}
