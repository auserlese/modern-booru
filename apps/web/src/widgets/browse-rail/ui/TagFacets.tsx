import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";

import { queryTextProperties, useCapture } from "~/shared/analytics";
import { categoryDot, categoryLabel, categoryOrder } from "~/entities/tag";
import { postsQuery } from "~/entities/post";
import type { TagCategory } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { mergeTagCounts } from "~/shared/lib/tag-counts";
import type { BrowseParams } from "~/shared/lib/routes";
import { browseHref } from "~/shared/lib/routes";
import { sectionTitle } from "~/shared/ui/components/section-title";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/shared/ui/primitives/collapsible";

import { type Facet, facetsOf } from "../model/facets";
import {
  clearTag,
  onlyTag,
  readQuery,
  tagState,
  withTag,
  withoutTag,
} from "../model/query-filters";

const VISIBLE = 12;
const collapsedByDefault: ReadonlySet<TagCategory> = new Set(["meta"]);

function flip(set: ReadonlySet<TagCategory>, category: TagCategory) {
  const next = new Set(set);

  if (!next.delete(category)) {
    next.add(category);
  }

  return next;
}

/** What a click on a facet did, for analytics. */
type FacetClick = { action: "add" | "exclude" | "only" | "remove"; category: TagCategory };

const action =
  "inline-flex h-5 min-w-5 items-center justify-center rounded-sm px-1 font-mono text-[11px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * One tag of the rail. The add and exclude buttons only show under the pointer or focus, so they are only rendered
 * from then on: a rail of sixty rows would otherwise ship, and hydrate, a hundred and twenty buttons nobody sees.
 */
function FacetRow({
  facet,
  category,
  query,
  go,
}: {
  facet: Facet;
  category: TagCategory;
  query: ReturnType<typeof readQuery>;
  go: (q: string, click: FacetClick) => void;
}) {
  const [engaged, setEngaged] = useState(false);
  const state = tagState(query, facet.name);
  const pick = (q: string, kind: FacetClick["action"]) => {
    go(q, { action: kind, category });
  };

  return (
    <li
      className="group/tag flex h-[22px] items-center gap-2"
      onPointerEnter={() => setEngaged(true)}
      onFocus={() => setEngaged(true)}
    >
      <span
        aria-hidden
        className={cn("size-1.5 shrink-0 rounded-full", categoryDot[category])}
      />
      <button
        type="button"
        data-attr="facet-tag"
        title={
          state === "none" ? m.facet_only({ tag: facet.name }) : m.facet_remove({ tag: facet.name })
        }
        onClick={() => {
          pick(
            state === "none" ? onlyTag(facet.name) : clearTag(query, facet.name),
            state === "none" ? "only" : "remove"
          );
        }}
        className={cn(
          "h-full min-w-0 flex-1 truncate text-left text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          state === "excluded" && "text-muted-foreground line-through",
          state === "included" && "text-foreground"
        )}
      >
        {facet.name.replaceAll("_", " ")}
      </button>
      {state === "none" ? (
        engaged ? (
          <span className="hidden items-center group-focus-within/tag:flex group-hover/tag:flex">
            <button
              type="button"
              aria-label={m.facet_add({ tag: facet.name })}
              title={m.facet_add({ tag: facet.name })}
              onClick={() => {
                pick(withTag(query, facet.name), "add");
              }}
              className={action}
            >
              +
            </button>
            <button
              type="button"
              aria-label={m.facet_exclude({ tag: facet.name })}
              title={m.facet_exclude({ tag: facet.name })}
              onClick={() => {
                pick(withoutTag(query, facet.name), "exclude");
              }}
              className={action}
            >
              {"−"}
            </button>
          </span>
        ) : null
      ) : (
        <button
          type="button"
          aria-label={m.facet_remove({ tag: facet.name })}
          title={m.facet_remove({ tag: facet.name })}
          onClick={() => {
            pick(clearTag(query, facet.name), "remove");
          }}
          className={action}
        >
          {"×"}
        </button>
      )}
      <span
        className={cn(
          "w-8 shrink-0 text-right font-mono text-[10.5px] text-subtle tabular-nums",
          state === "none" && "group-focus-within/tag:hidden group-hover/tag:hidden"
        )}
      >
        {facet.count}
      </span>
    </li>
  );
}

/** The tags of the posts on screen, grouped as on the post, each one a way to narrow the search. */
export function TagFacets({ search }: { search: BrowseParams }) {
  const navigate = useNavigate();
  // The grid asks for the same key, so this reads its pages and sends nothing.
  const posts = useInfiniteQuery(postsQuery(search));
  const groups = useMemo(() => facetsOf(mergeTagCounts(posts.data?.pages)), [posts.data?.pages]);
  const query = readQuery(search.q);
  const [closed, setClosed] = useState<ReadonlySet<TagCategory>>(collapsedByDefault);
  const [expanded, setExpanded] = useState<ReadonlySet<TagCategory>>(new Set());
  const capture = useCapture();
  const go = (q: string, click: FacetClick) => {
    capture("search:tag_click", {
      source_id: search.source,
      from: "facet",
      tag_category: click.category,
      action: click.action,
    });
    capture("search:query_submit", {
      ...queryTextProperties(q, false),
      source_id: search.source,
      search_mode: "tag",
      input_method: "facet",
    });
    void navigate(browseHref({ source: search.source, q }));
  };

  const shown = categoryOrder.filter((category) => groups[category].length > 0);

  if (shown.length === 0) {
    return null;
  }

  return (
    <div
      className="flex flex-col gap-4"
      data-testid="tag-facets"
    >
      {shown.map((category) => {
        const facets = groups[category];
        const isClosed = closed.has(category);
        const all = expanded.has(category);
        const rows: Facet[] = all ? facets : facets.slice(0, VISIBLE);

        return (
          <Collapsible
            key={category}
            open={!isClosed}
            onOpenChange={() => {
              setClosed(flip(closed, category));
            }}
            render={<section className="flex flex-col" />}
          >
            <CollapsibleTrigger className="mb-1 flex items-center gap-2 border-b pb-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full", categoryDot[category])}
              />
              <span className={sectionTitle}>{categoryLabel[category]()}</span>
              <span className="font-mono text-[10.5px] text-subtle">{facets.length}</span>
              <span
                aria-hidden
                className="ml-auto font-mono text-muted-foreground"
              >
                {isClosed ? "+" : "−"}
              </span>
            </CollapsibleTrigger>

            <CollapsibleContent render={<ul className="flex flex-col" />}>
              <>
                {rows.map((facet) => (
                  <FacetRow
                    key={facet.name}
                    facet={facet}
                    category={category}
                    query={query}
                    go={go}
                  />
                ))}
                {facets.length > VISIBLE ? (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setExpanded(flip(expanded, category));
                      }}
                      className="py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {all ? m.facet_less() : m.facet_more({ count: facets.length - VISIBLE })}
                    </button>
                  </li>
                ) : null}
              </>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </div>
  );
}
