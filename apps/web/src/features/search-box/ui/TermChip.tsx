import { type Term, isWildcard } from "@unibooru/query";
import { useQuery } from "@tanstack/react-query";

import { categoryDot, tagQuery } from "~/entities/tag";
import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { tagLabel } from "~/shared/lib/format";

import { invalidMessage, modeLabel, modeMark, nextMode, termBody } from "../model/describe-term";

const modeStyle = {
  and: "border-border bg-card",
  or: "border-primary/60 bg-primary/10",
  not: "border-destructive/60 bg-destructive/10",
} as const;

function TagDot({ source, name }: { source: SourceId; name: string }) {
  const tag = useQuery({ ...tagQuery(source, name), retry: false });

  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        tag.data ? categoryDot[tag.data.category] : "bg-muted-foreground/40"
      )}
    />
  );
}

/**
 * One term of the Query. Clicking the text cycles required, any-of and excluded; the cross removes it.
 * A term the shared parser rejects is outlined in red and says why, instead of being sent.
 */
export function TermChip({
  term,
  source,
  onCycle,
  onRemove,
}: {
  term: Term;
  source: SourceId;
  onCycle: () => void;
  onRemove: () => void;
}) {
  const text = term.kind === "invalid" ? term.text : termBody(term);
  const label = term.kind === "tag" ? tagLabel(text) : text;
  const mode = term.kind === "order" || term.kind === "invalid" ? null : term.mode;
  const cycles = mode !== null;
  const describe = term.kind === "invalid" ? invalidMessage[term.reason]() : undefined;

  return (
    <li
      title={describe}
      data-invalid={term.kind === "invalid" ? "" : undefined}
      className={cn(
        "flex h-7 shrink-0 items-center rounded-xs border text-[12.5px] whitespace-nowrap",
        term.kind === "invalid"
          ? "border-destructive bg-destructive/15 text-destructive"
          : modeStyle[mode ?? "and"],
        term.kind === "tag" || term.kind === "order" || term.kind === "invalid"
          ? ""
          : "font-mono text-xs"
      )}
    >
      <button
        type="button"
        data-attr="search-chip"
        disabled={!cycles}
        onClick={onCycle}
        aria-label={
          mode === null
            ? label
            : m.search_chip_cycle({
                term: label,
                mode: modeLabel[mode](),
                next: modeLabel[nextMode[mode]](),
              })
        }
        className="flex h-full items-center gap-1.5 rounded-l-xs pr-1 pl-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 enabled:hover:bg-muted/60 disabled:cursor-default"
      >
        {term.kind === "tag" && !isWildcard(term.name) ? (
          <TagDot
            source={source}
            name={term.name}
          />
        ) : null}
        {mode === null || mode === "and" ? null : (
          <span
            aria-hidden
            className="font-mono text-xs text-muted-foreground"
          >
            {modeMark[mode]}
          </span>
        )}
        <span
          className={cn(mode === "not" && "line-through decoration-destructive/70")}
        >
          {label}
        </span>
      </button>
      <button
        type="button"
        data-attr="search-chip-remove"
        onClick={onRemove}
        aria-label={m.search_chip_remove({ term: label })}
        className="flex h-full w-6 items-center justify-center rounded-r-xs text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <span aria-hidden>{"×"}</span>
      </button>
    </li>
  );
}
