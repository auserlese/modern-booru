import { addTerm, parse, serialize, tagTerm } from "@nocturne/query";
import { useNavigate } from "react-router";

import { categoryDot } from "@/entities/tag";
import type { Post } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { tagLabel } from "@/shared/lib/format";
import { type BrowseParams, browseHref } from "@/shared/lib/routes";
import { MinusIcon } from "@/shared/ui/components/icons";

import { refineChips } from "../model/refine";

/** The tags that go with the posts on screen: click one to require it, its minus half to exclude it. */
export function RefineStrip({ posts, search }: { posts: readonly Post[]; search: BrowseParams }) {
  const navigate = useNavigate();
  const query = parse(search.q).query;
  const named = new Set(
    search.raw
      ? search.q.split(/\s+/).map((word) => word.replace(/^[-~]/, ""))
      : query.terms.flatMap((term) => (term.kind === "tag" ? [term.name] : []))
  );
  const chips = refineChips(posts, named);

  if (chips.length === 0) {
    return null;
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
          <li
            key={tag.name}
            className="group/chip flex shrink-0 items-stretch overflow-hidden rounded-full border bg-card transition-colors hover:border-border-strong"
          >
            <button
              type="button"
              onClick={() => {
                refine(tag.name, false);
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
                refine(tag.name, true);
              }}
              className="flex w-0 items-center justify-center overflow-hidden border-l text-muted-foreground opacity-0 transition-[width,opacity] outline-none group-focus-within/chip:w-7 group-focus-within/chip:opacity-100 group-hover/chip:w-7 group-hover/chip:opacity-100 hover:bg-muted hover:text-destructive"
            >
              <MinusIcon />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
