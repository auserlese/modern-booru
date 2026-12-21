import { type Mode, type Term, isWildcard } from "@unibooru/query";
import { useQuery } from "@tanstack/react-query";
import { LuMinus, LuPlus, LuX } from "react-icons/lu";

import { categoryDot, tagQuery } from "~/entities/tag";
import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

import { invalidMessage } from "../model/describe-term";
import { termText } from "../model/summarize";

const SEGMENT =
  "flex size-11 shrink-0 items-center justify-center text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-pressed:text-foreground";

/**
 * One term of the search, sized for a thumb. The mode is two explicit buttons (include, exclude) that say which is
 * on, and the cross removes the term: nothing happens by tapping the name, unlike the desktop chip.
 */
export function SheetChip({
  term,
  source,
  onMode,
  onRemove,
}: {
  term: Term;
  source: SourceId;
  onMode: (mode: Mode) => void;
  onRemove: () => void;
}) {
  const label = termText(term).replace(/^[−~]/, "");
  const mode = term.kind === "order" || term.kind === "invalid" ? null : term.mode;
  const known = useQuery({
    ...tagQuery(source, term.kind === "tag" ? term.name : ""),
    retry: false,
    enabled: term.kind === "tag" && !isWildcard(term.name),
  });

  return (
    <li
      data-mode={mode ?? undefined}
      data-invalid={term.kind === "invalid" ? "" : undefined}
      className={cn(
        "flex max-w-full min-w-0 items-center overflow-hidden rounded-xl border text-[15px]",
        term.kind === "invalid" && "border-destructive bg-destructive/15 text-destructive",
        mode === "and" && "border-border bg-card",
        mode === "or" && "border-primary/60 bg-primary/10",
        mode === "not" && "border-destructive/60 bg-destructive/10"
      )}
    >
      <span className="flex min-h-11 min-w-0 items-center gap-2 pr-1 pl-3">
        {term.kind === "tag" && !isWildcard(term.name) ? (
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              known.data ? categoryDot[known.data.category] : "bg-muted-foreground/40"
            )}
          />
        ) : null}
        {mode === "or" ? (
          <span
            aria-hidden
            className="shrink-0 font-mono text-xs text-muted-foreground"
          >
            ~
          </span>
        ) : null}
        <span
          className={cn(
            "min-w-0 break-words",
            mode === "not" && "line-through decoration-destructive/70"
          )}
        >
          {label}
        </span>
        {term.kind === "invalid" ? (
          <span className="sr-only">{invalidMessage[term.reason]()}</span>
        ) : null}
      </span>
      {mode === null ? null : (
        <span
          role="group"
          aria-label={m.search_chip_mode_label({ term: label })}
          className="flex shrink-0 border-l"
        >
          <button
            type="button"
            aria-pressed={mode === "and"}
            aria-label={m.search_chip_include({ term: label })}
            onClick={() => {
              onMode("and");
            }}
            className={cn(SEGMENT, mode === "and" && "bg-muted")}
          >
            <LuPlus aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={mode === "not"}
            aria-label={m.search_chip_exclude({ term: label })}
            onClick={() => {
              onMode("not");
            }}
            className={cn(
              SEGMENT,
              "border-l",
              mode === "not" && "bg-destructive/20 text-destructive"
            )}
          >
            <LuMinus aria-hidden />
          </button>
        </span>
      )}
      <button
        type="button"
        aria-label={m.search_chip_remove({ term: label })}
        data-attr="search-chip-remove"
        onClick={onRemove}
        className={cn(SEGMENT, "border-l")}
      >
        <LuX aria-hidden />
      </button>
    </li>
  );
}
