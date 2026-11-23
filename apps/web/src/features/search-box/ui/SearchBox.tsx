import {
  type Mode,
  type Query,
  addTerm,
  cycleMode,
  parse,
  removeTermAt,
  replaceTermAt,
  serialize,
  tagTerm,
} from "@nocturne/query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { autocompleteQuery, categoryDot, tagQuery } from "@/entities/tag";
import type { Tag } from "@/shared/api";
import { m } from "@/shared/i18n";
import { useBrowseParams } from "@/shared/lib/browse-params";
import { cn } from "@/shared/lib/cn";
import { formatCompact, tagLabel } from "@/shared/lib/format";
import { browseHref } from "@/shared/lib/routes";
import { useDebounced } from "@/shared/lib/use-debounced";
import { Button } from "@/shared/ui/primitives/button";

import { invalidMessage } from "../model/describe-term";
import { TermChip } from "./TermChip";

/** Text that is not a plain tag word (a metatag in progress, a quote) is not sent to autocomplete. */
function autocompleteText(draft: string): { text: string; mode: Mode } | null {
  const mode: Mode = draft.startsWith("-") ? "not" : draft.startsWith("~") ? "or" : "and";
  const body = mode === "and" ? draft : draft.slice(1);
  const text = body.trim().replaceAll(/\s+/g, "_").toLowerCase();

  return text.length < 2 || /["*:]/.test(text) ? null : { text, mode };
}

const FIELD =
  "flex min-h-9 w-full min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-lg border bg-card px-2 py-1 focus-within:ring-2 focus-within:ring-ring/60";

/**
 * The search field. The URL holds the Query text (and whether it is raw), so reloads, sharing and Back
 * all work; every change here is a navigation. In raw mode the field is a plain text box and nothing is parsed.
 */
export function SearchBox() {
  const { source, q, raw } = useBrowseParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  const query: Query = parse(q).query;
  const draftIssues = parse(draft).issues;

  const wanted = raw ? null : autocompleteText(draft);
  const debounced = useDebounced(wanted?.text ?? "", 200);
  const suggestions = useQuery({
    ...autocompleteQuery(source, debounced),
    enabled: debounced.length >= 2 && wanted !== null,
  });
  const options: readonly Tag[] =
    wanted?.text === debounced && !closed ? (suggestions.data ?? []) : [];

  // `/` jumps to the search from anywhere that is not already a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const go = (next: Query) => {
    void navigate(browseHref({ source, q: serialize(next), raw }));
  };

  const commitText = (text: string) => {
    const { query: typed } = parse(text);

    if (typed.terms.length === 0) {
      return;
    }

    go(typed.terms.reduce<Query>((all, term) => addTerm(all, term), query));
    setDraft("");
    setActive(-1);
  };

  const pick = (tag: Tag) => {
    queryClient.setQueryData(tagQuery(source, tag.name).queryKey, tag);
    go(addTerm(query, tagTerm(tag.name, wanted?.mode ?? "and")));
    setDraft("");
    setActive(-1);
  };

  if (raw) {
    return (
      <div className="flex w-full max-w-2xl items-center gap-2">
        <form
          role="search"
          key={q}
          className="flex min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            const text = new FormData(event.currentTarget).get("q");

            void navigate(
              browseHref({ source, q: typeof text === "string" ? text.trim() : "", raw: true })
            );
          }}
        >
          <input
            ref={inputRef}
            type="search"
            name="q"
            defaultValue={q}
            aria-label={m.search_label_raw()}
            placeholder={m.search_placeholder_raw()}
            autoComplete="off"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 rounded-lg border bg-card px-3 font-mono text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
          />
        </form>
        <RawToggle
          pressed
          onToggle={() => void navigate(browseHref({ source, q, raw: false }))}
        />
      </div>
    );
  }

  return (
    <div className="relative flex w-full max-w-2xl items-start gap-2">
      <form
        role="search"
        className="min-w-0 flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          const highlighted = options[active];

          if (highlighted) {
            pick(highlighted);
          } else {
            commitText(draft);
          }
        }}
      >
        <div
          className={FIELD}
          onClick={() => inputRef.current?.focus()}
        >
          <ul
            aria-label={m.search_chips_label()}
            className="flex flex-wrap items-center gap-1.5"
          >
            {query.terms.map((term, index) => (
              <TermChip
                // The URL is the list, so position is identity.
                // oxlint-disable-next-line react/no-array-index-key
                key={`${index}:${serialize({ terms: [term] })}`}
                term={term}
                source={source}
                onCycle={() => {
                  go(replaceTermAt(query, index, cycleMode(term)));
                }}
                onRemove={() => {
                  go(removeTermAt(query, index));
                }}
              />
            ))}
          </ul>
          <input
            ref={inputRef}
            role="combobox"
            aria-label={m.browse_search_label()}
            aria-autocomplete="list"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
            aria-invalid={draftIssues.length > 0 || undefined}
            value={draft}
            placeholder={query.terms.length === 0 ? m.search_placeholder() : ""}
            autoComplete="off"
            spellCheck={false}
            className={cn(
              "h-7 min-w-24 flex-1 bg-transparent px-1 font-mono text-sm outline-none placeholder:text-muted-foreground",
              draftIssues.length > 0 && "text-destructive"
            )}
            onChange={(event) => {
              const value = event.target.value;
              const open = (value.match(/"/g) ?? []).length % 2 === 1;

              setClosed(false);
              setActive(-1);

              if (/\s$/.test(value) && !open && value.trim() !== "") {
                commitText(value);
              } else {
                setDraft(value);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && draft === "" && query.terms.length > 0) {
                event.preventDefault();
                go(removeTermAt(query, query.terms.length - 1));
              } else if (event.key === "ArrowDown" && options.length > 0) {
                event.preventDefault();
                setActive((value) => (value + 1) % options.length);
              } else if (event.key === "ArrowUp" && options.length > 0) {
                event.preventDefault();
                setActive((value) => (value <= 0 ? options.length - 1 : value - 1));
              } else if (event.key === "Escape") {
                if (options.length > 0) {
                  event.preventDefault();
                  setClosed(true);
                } else {
                  inputRef.current?.blur();
                }
              }
            }}
          />
        </div>
        {options.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={m.search_suggestions_label()}
            className="absolute top-full left-0 z-50 mt-1 w-full max-w-md overflow-hidden rounded-lg border bg-card py-1 shadow-xl"
          >
            {options.map((tag, index) => (
              <li
                key={tag.name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm",
                  index === active ? "bg-muted" : "hover:bg-muted/60"
                )}
                // The input keeps focus, so a click must not blur it before the pick lands.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(tag);
                }}
              >
                <span
                  aria-hidden
                  className={cn("size-2 shrink-0 rounded-full", categoryDot[tag.category])}
                />
                <span className="min-w-0 flex-1 break-words">{tagLabel(tag.name)}</span>
                {tag.postCount === null ? null : (
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {formatCompact(tag.postCount)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {draftIssues[0] ? (
          <p
            role="status"
            className="px-1 pt-1 text-xs text-destructive"
          >
            {m.search_invalid_hint({ reason: invalidMessage[draftIssues[0].reason]() })}
          </p>
        ) : null}
      </form>
      <RawToggle
        pressed={false}
        onToggle={() => void navigate(browseHref({ source, q, raw: true }))}
      />
      {query.terms.length > 0 ? (
        <Button
          variant="ghost"
          aria-label={m.browse_search_clear()}
          title={m.browse_search_clear()}
          onClick={() => void navigate(browseHref({ source, raw }))}
        >
          <span aria-hidden>{"×"}</span>
        </Button>
      ) : null}
    </div>
  );
}

function RawToggle({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <Button
      variant={pressed ? "default" : "outline"}
      aria-pressed={pressed}
      title={m.search_raw_hint()}
      onClick={onToggle}
    >
      {m.search_raw_label()}
    </Button>
  );
}
