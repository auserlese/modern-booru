import { followTargetOf, parse, serializeTerm } from "@unibooru/query";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { LuPanelLeft } from "react-icons/lu";

import { postsQuery } from "~/entities/post";
import { useBlacklistFilter } from "~/features/blacklist";
import { FollowButton, type KnownFollow } from "~/features/follow-button";
import { GridDensityControl } from "~/features/grid-density";
import type { PostPage } from "~/shared/api";
import { m } from "~/shared/i18n";
import type { BrowseParams } from "~/shared/lib/routes";
import { shortcuts } from "~/shared/lib/shortcuts/registry";
import { cn } from "~/shared/lib/cn";
import { FiltersMenu } from "~/widgets/browse-rail";
import { useGridStyle } from "~/widgets/post-grid";
import { browseHref } from "~/shared/lib/routes";

import { type SortId, withSort } from "../model/sort";
import { SortMenu } from "./SortMenu";
import { ViewSwitch } from "~/shared/ui/components/ViewSwitch";
import { Tip } from "~/shared/ui/components/Tip";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

const RAIL_KEYS = shortcuts.find((shortcut) => shortcut.id === "rail")?.display[0] ?? "";

/** What the first page of a search says about following it. A page without the answer leaves the button to the list of Follows. */
const knownFollow = (page: PostPage | undefined): KnownFollow | undefined =>
  !page ? "pending" : page.follow === undefined ? undefined : { id: page.follow?.id ?? null };

/** The head of the main column: the filters toggle, the title and counts, then follow, sort and the grid style. */
export function MainHead({
  search,
  sourceName,
  railOpen,
  onToggleRail,
}: {
  search: BrowseParams;
  sourceName: string;
  railOpen: boolean;
  onToggleRail: () => void;
}) {
  const navigate = useNavigate();
  const [style, setStyle] = useGridStyle();
  // Shares the grid's query: nothing more is fetched for the head, not even whether the search is followed.
  const query = useInfiniteQuery(postsQuery(search));
  const { posts, hidden } = useBlacklistFilter(query.data?.pages, search.source);
  // The sort has its own menu, so an `order:` term is not part of the title.
  const parsed = parse(search.q).query.terms.filter((term) => term.kind !== "order");
  const terms = search.raw
    ? search.q.trim().split(/\s+/).filter(Boolean)
    : parsed.map((term) => serializeTerm(term));
  const hasTerms = terms.length > 0;
  const filtered = !search.raw && parsed.length > 0;
  const toggleLabel = railOpen ? m.head_toggle_hide() : m.head_toggle_show();

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3 max-[720px]:gap-y-2.5">
      <Tip label={`${toggleLabel}  ${RAIL_KEYS}`}>
        <button
          type="button"
          aria-pressed={railOpen}
          aria-label={toggleLabel}
          onClick={onToggleRail}
          className={cn(
            "relative -ml-2 flex size-[34px] shrink-0 items-center justify-center rounded-lg text-subtle outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 aria-pressed:text-muted-foreground aria-pressed:hover:text-foreground"
          )}
        >
          <LuPanelLeft size={18} />
          {!railOpen && filtered ? (
            <span
              role="img"
              aria-label={m.head_filters_active()}
              className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
            />
          ) : null}
        </button>
      </Tip>
      <span
        aria-hidden
        className="h-8 w-px shrink-0 bg-border"
      />
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="min-w-0 truncate text-[22px] leading-[1.2] font-semibold tracking-[-0.01em] text-foreground">
          {hasTerms ? terms.join("  ") : m.browse_all_posts()}
        </h1>
        <p className="flex items-center gap-2.5 overflow-hidden text-[12.5px] whitespace-nowrap text-subtle">
          {query.data ? (
            <>
              <span>
                {/* One text node per element: a translated page swaps text nodes, and React must never have to remove one. */}
                <span className="font-mono text-muted-foreground">{`${posts.length}${query.hasNextPage ? "+" : ""}`}</span>{" "}
                <span>{m.head_results()}</span>
              </span>
              {hidden > 0 ? (
                <span
                  data-testid="hidden-count"
                  className="text-destructive before:mr-2.5 before:text-subtle before:content-['·']"
                >
                  <span className="font-mono">{hidden}</span> <span>{m.head_hidden()}</span>
                </span>
              ) : null}
            </>
          ) : query.isPending ? (
            <Skeleton
              aria-hidden
              className="inline-flex w-20 rounded-sm text-transparent"
            >
              {"\u00a0"}
            </Skeleton>
          ) : (
            "\u00a0"
          )}
        </p>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 max-[720px]:ml-0 max-[720px]:w-full max-[720px]:shrink">
        <FollowButton
          variant="head"
          target={followTargetOf(search.source, search.q, search.raw)}
          known={knownFollow(query.data?.pages[0])}
          sourceName={sourceName}
        />
        <SortMenu
          q={search.q}
          source={search.source}
          sourceLabel={sourceName}
          onChoose={(id: SortId) => {
            void navigate(browseHref({ ...search, q: withSort(search.q, id) }));
          }}
        />
        {search.raw ? null : <FiltersMenu search={search} />}
        <ViewSwitch
          value={style}
          onChange={setStyle}
        >
          <GridDensityControl />
        </ViewSwitch>
      </div>
    </div>
  );
}
