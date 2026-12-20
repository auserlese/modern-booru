import { addTerm, parse, serialize, tagTerm } from "@unibooru/query";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { LuMinus } from "react-icons/lu";

import { sourcesQuery, useHasCredential } from "~/entities/source";
import { categoryDot } from "~/entities/tag";
import { tagBudget } from "~/features/search-box";
import type { TagCount } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { tagLabel } from "~/shared/lib/format";
import { type BrowseParams, browseHref } from "~/shared/lib/routes";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { refineChips } from "../model/refine";

/** The tags that go with the posts on screen: click one to require it, its minus half to exclude it. */
export function RefineStrip({
  counts,
  posts,
  search,
}: {
  counts: readonly TagCount[];
  /** How many Posts the counts are over. */
  posts: number;
  search: BrowseParams;
}) {
  const navigate = useNavigate();
  const query = parse(search.q).query;
  const named = new Set(
    search.raw
      ? search.q.split(/\s+/).map((word) => word.replace(/^[-~]/, ""))
      : query.terms.flatMap((term) => (term.kind === "tag" ? [term.name] : []))
  );
  const chips = refineChips(counts, posts, named);
  const hasKey = useHasCredential(search.source);
  const sources = useQuery(sourcesQuery);
  const budget = tagBudget(query, search.source, hasKey);

  if (chips.length === 0) {
    return null;
  }

  // A tag added past the Source's limit only turns the grid into an error, so a full search says what to do instead.
  if (!search.raw && budget.hard && budget.full && budget.limit !== null) {
    return (
      <p
        role="note"
        className="-mt-1 mb-4 text-xs text-muted-foreground"
      >
        {m.refine_limit({
          source: sources.data?.items.find((item) => item.id === search.source)?.name ?? search.source,
          limit: budget.limit,
        })}
      </p>
    );
  }

  const refine = (name: string, exclude: boolean) => {
    const q = search.raw
      ? `${search.q} ${exclude ? "-" : ""}${name}`.trim()
      : serialize(addTerm(query, tagTerm(name, exclude ? "not" : "and")));

    void navigate(browseHref({ ...search, q }));
  };

  return (
    <div
      role="group"
      aria-label={m.refine_label()}
      className="-mt-1 mb-4 flex min-w-0 items-center gap-3"
    >
      <span className="shrink-0 text-[10.5px] tracking-[0.1em] text-subtle uppercase">
        {m.refine_label()}
      </span>
      <ul className="flex min-w-0 gap-1.5 overflow-x-auto pr-10 [mask-image:linear-gradient(90deg,#000_90%,transparent)] [scrollbar-width:none]">
        {chips.map(({ tag, share }) => (
          <RefineChip
            key={tag.name}
            tag={tag}
            share={share}
            onRefine={refine}
          />
        ))}
      </ul>
    </div>
  );
}

/** The exclude button opens under the pointer or focus; with no pointer to hover (a touch screen) it is always open. */
function RefineChip({
  tag,
  share,
  onRefine,
}: {
  tag: Pick<TagCount, "name" | "category">;
  share: number;
  onRefine: (name: string, exclude: boolean) => void;
}) {
  return (
    <>
          <li
            className="group/chip flex shrink-0 items-stretch overflow-hidden rounded-full border bg-card transition-colors hover:border-border-strong"
          >
            <button
              type="button"
              onClick={() => {
                onRefine(tag.name, false);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-[5px] text-[12.5px] whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <span
                aria-hidden
                className={cn("size-1.5 shrink-0 rounded-full", categoryDot[tag.category])}
              />
              {tagLabel(tag.name)}
              <span className="font-mono text-[10.5px] text-subtle">{Math.round(share * 100)}%</span>
            </button>
            <button
              type="button"
              aria-label={m.refine_exclude({ tag: tagLabel(tag.name) })}
              title={m.refine_exclude({ tag: tagLabel(tag.name) })}
              onClick={() => {
                onRefine(tag.name, true);
              }}
              className="flex w-0 items-center justify-center overflow-hidden border-l text-muted-foreground opacity-0 transition-[width,opacity] outline-none group-focus-within/chip:w-7 group-focus-within/chip:opacity-100 group-hover/chip:w-7 group-hover/chip:opacity-100 hover:bg-muted hover:text-destructive [@media(hover:none)]:w-9 [@media(hover:none)]:opacity-100"
            >
              <LuMinus />
            </button>
          </li>
    </>
  );
}

const PLACEHOLDER_CHIPS = [
  { id: "a", width: "w-24" },
  { id: "b", width: "w-16" },
  { id: "c", width: "w-28" },
  { id: "d", width: "w-20" },
  { id: "e", width: "w-24" },
  { id: "f", width: "w-14" },
];

/**
 * Holds the strip's place while the first page loads. A chip's box is measured from the same padding, border and
 * text size as a real one, so the grid does not move when the strip arrives.
 */
export function RefineStripSkeleton() {
  return (
    <div
      aria-hidden
      className="-mt-1 mb-4 flex min-w-0 items-center gap-3 overflow-hidden"
    >
      <span className="shrink-0 text-[10.5px] tracking-[0.1em] text-subtle uppercase">
        {m.refine_label()}
      </span>
      <ul className="flex min-w-0 gap-1.5 overflow-hidden pr-10">
        {PLACEHOLDER_CHIPS.map(({ id, width }) => (
          <li
            key={id}
            className="flex shrink-0 rounded-full border border-transparent"
          >
            <Skeleton
              className={cn("inline-flex rounded-full px-2.5 py-[5px] text-[12.5px] text-transparent", width)}
            >
              {"\u00a0"}
            </Skeleton>
          </li>
        ))}
      </ul>
    </div>
  );
}
