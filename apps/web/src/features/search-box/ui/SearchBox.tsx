import {
  type Query,
  addTerm,
  cycleMode,
  parse,
  removeTermAt,
  replaceTermAt,
  serialize,
  tagTerm,
} from "@unibooru/query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { LuSearch, LuX } from "react-icons/lu";

import { autocompleteQuery, categoryDot, tagQuery } from "~/entities/tag";
import { usePreferences } from "~/entities/account";
import {
  type SearchInputMethod,
  queryProperties,
  queryTextProperties,
  riskyRatings,
  termKind,
  useCapture,
} from "~/shared/analytics";
import type { Tag } from "~/shared/api";
import { sourcesQuery, useHasCredential } from "~/entities/source";
import { m } from "~/shared/i18n";
import { useShortcuts } from "~/shared/lib/shortcuts/use-shortcuts";
import { useBrowseParams } from "~/shared/lib/browse-params";
import { cn } from "~/shared/lib/cn";
import { formatCompact, tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { useDebounced } from "~/shared/lib/use-debounced";

import { invalidMessage } from "../model/describe-term";
import { autocompleteText } from "../model/autocomplete-text";
import { tagBudget, canAdd } from "../model/tag-budget";
import { useSpaceHint } from "../model/use-space-hint";
import { applyJoin } from "../model/space-hint";
import { useVariant } from "../model/use-variant";
import { END, FIELD, ROUND_BUTTON, START } from "./pill";
import { BudgetNote } from "./BudgetNote";
import { SpaceHint } from "./SpaceHint";
import { TermChip } from "./TermChip";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/shared/ui/primitives/input-group";
import { Kbd } from "~/shared/ui/primitives/kbd";

/**
 * The search field. The URL holds the Query text (and whether it is raw), so reloads, sharing and Back
 * all work; every change here is a navigation. In raw mode the field is a plain text box and nothing is parsed.
 */
export function SearchBox({
  leading,
  trailing,
  className,
}: {
  className?: string;
  /** At the pill's left end (the Source switch); owned by a feature this one may not import. */
  leading?: ReactNode;
  /** Before the clear button (the save-search button). */
  trailing?: ReactNode;
}) {
  const { source, q, raw } = useBrowseParams();
  const capture = useCapture();
  const { preferences, isAccount, safeModeLocked } = usePreferences();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const hasKey = useHasCredential(source);
  const sources = useQuery(sourcesQuery);
  const sourceName = sources.data?.items.find((item) => item.id === source)?.name ?? source;
  const query: Query = parse(q).query;
  const budget = tagBudget(query, source, hasKey);
  const spaceHint = useVariant("space-hint");
  const joinable = useSpaceHint(source, query, spaceHint && !raw);
  const draftIssues = parse(draft).issues;

  const wanted = raw ? null : autocompleteText(draft);
  const debounced = useDebounced(wanted?.text ?? "", 200);
  const suggestions = useQuery({
    ...autocompleteQuery(source, debounced),
    enabled: debounced.length >= 2 && wanted !== null,
  });
  const options: readonly Tag[] =
    wanted?.text === debounced && !closed ? (suggestions.data ?? []) : [];

  // When the chips do not all fit, the row shows its end, which is where the newest term lands.
  useEffect(() => {
    const row = chipsRef.current;

    if (row && query.terms.length > 0) {
      row.scrollLeft = row.scrollWidth;
    }
  }, [query.terms.length]);

  // `/` jumps to the search from anywhere that is not already a text field.
  useShortcuts({
    search: (event) => {
      event.preventDefault();
      inputRef.current?.focus();
    },
  });

  const go = (next: Query) => {
    void navigate(browseHref({ source, q: serialize(next), raw }));
  };

  const captureSearch = (resulting: Query, inputMethod: SearchInputMethod) => {
    capture("search:query_submit", {
      ...queryProperties(resulting),
      source_id: source,
      search_mode: "tag",
      input_method: inputMethod,
    });
  };

  // A search for a rating Safe mode never returns: the visitor asked for it, so it is counted even though it finds nothing.
  const captureRatingBlock = (typed: Query) => {
    const ratings = riskyRatings(typed);

    if (preferences.safeMode && ratings.length > 0) {
      capture("safety:rating_filter_block", {
        source_id: source,
        requested_rating: ratings.join(","),
        via: "search_term",
        is_account: isAccount,
        safe_mode_locked: safeModeLocked,
      });
    }
  };

  const captureRemoval = (
    term: Query["terms"][number],
    remaining: number,
    via: "chip" | "backspace" | "clear"
  ) => {
    capture("search:term_remove", {
      source_id: source,
      term_kind: termKind(term),
      remaining_count: remaining,
      via,
    });
  };

  const commitText = (text: string) => {
    const { query: typed } = parse(text);

    if (typed.terms.length === 0) {
      return;
    }

    // Past a Source's own limit the search would only fail, so the terms that do not fit stay out and say why.
    let next = query;
    let refused = false;

    for (const term of typed.terms) {
      const added = addTerm(next, term);

      if (added === next) {
        continue;
      }

      if (canAdd(next, term, source, hasKey)) {
        next = added;
      } else {
        refused = true;
      }
    }

    setBlocked(refused);
    setClosed(refused);

    if (refused) {
      capture("search:tag_limit_block", { source_id: source, surface: "grid" });
    }

    if (next === query) {
      return;
    }

    go(next);
    captureSearch(next, "typed");
    captureRatingBlock(typed);
    setDraft("");
    setActive(-1);
  };

  const pick = (tag: Tag) => {
    const term = tagTerm(tag.name, wanted?.mode ?? "and");

    if (!canAdd(query, term, source, hasKey)) {
      capture("search:tag_limit_block", { source_id: source, surface: "grid" });
      setBlocked(true);
      setClosed(true);
      return;
    }

    queryClient.setQueryData(tagQuery(source, tag.name).queryKey, tag);
    const next = addTerm(query, term);

    go(next);
    captureSearch(next, "autocomplete");
    setDraft("");
    setActive(-1);
  };

  const clear =
    q === "" ? null : (
      <button
        type="button"
        aria-label={m.browse_search_clear()}
        title={m.browse_search_clear()}
        data-attr="search-clear"
        onClick={() => {
          const [first] = query.terms;

          if (first) {
            captureRemoval(first, 0, "clear");
          }

          void navigate(browseHref({ source, raw }));
        }}
        className={cn(ROUND_BUTTON, "-mr-1.5")}
      >
        <LuX />
      </button>
    );

  if (raw) {
    return (
      <div className={cn("relative mx-auto flex w-full max-w-[640px] min-w-0 flex-1 items-center", className)}>
        <form
          role="search"
          key={q}
          className="min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            const text = new FormData(event.currentTarget).get("q");

            const queryText = typeof text === "string" ? text.trim() : "";

            void navigate(browseHref({ source, q: queryText, raw: true }));
            if (queryText) {
              capture("search:query_submit", {
                ...queryTextProperties(queryText, true),
                source_id: source,
                search_mode: "raw",
                input_method: "typed",
              });
              captureRatingBlock(parse(queryText).query);
            }
          }}
        >
          <InputGroup
            size="lg"
            className={FIELD}
          >
            <InputGroupAddon
              align="inline-start"
              className={START}
            >
              {leading}
              <LuSearch />
            </InputGroupAddon>
            <InputGroupInput
              ref={inputRef}
              type="search"
              name="q"
              data-attr="search-input"
              defaultValue={q}
              aria-label={m.search_label_raw()}
              placeholder={m.search_placeholder_raw()}
              autoComplete="off"
              spellCheck={false}
              className="h-7 min-w-0 px-1 font-mono placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
            />
            <InputGroupAddon
              align="inline-end"
              className={END}
            >
              <RawToggle
                pressed
                onToggle={() => void navigate(browseHref({ source, q, raw: false }))}
              />
              {trailing}
              {clear}
            </InputGroupAddon>
          </InputGroup>
        </form>
      </div>
    );
  }

  return (
    <div className={cn("relative mx-auto flex w-full max-w-[640px] min-w-0 flex-1 items-center", className)}>
      <form
        role="search"
        className="relative min-w-0 flex-1"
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
        <InputGroup
          size="lg"
          className={FIELD}
          onClick={() => inputRef.current?.focus()}
        >
          <InputGroupAddon
            align="inline-start"
            className={START}
          >
            {leading}
            <LuSearch className="max-[900px]:hidden" />
          </InputGroupAddon>
          <ul
            ref={chipsRef}
            aria-label={m.search_chips_label()}
            className="ml-1.5 flex max-w-[360px] min-w-16 shrink items-center gap-[5px] overflow-x-auto [scrollbar-width:none]"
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
                  captureRemoval(term, query.terms.length - 1, "chip");
                  go(removeTermAt(query, index));
                }}
              />
            ))}
          </ul>
          <InputGroupInput
            ref={inputRef}
            data-attr="search-input"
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
              "h-7 min-w-10 px-1 font-mono placeholder:text-subtle",
              draftIssues.length > 0 && "text-destructive"
            )}
            onChange={(event) => {
              const value = event.target.value;
              const open = (value.match(/"/g) ?? []).length % 2 === 1;

              setClosed(false);
              setBlocked(false);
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
                const last = query.terms.at(-1);

                if (last) {
                  captureRemoval(last, query.terms.length - 1, "backspace");
                }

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
          <InputGroupAddon
            align="inline-end"
            className={END}
          >
            {q === "" && draft === "" ? (
              <Kbd
                aria-hidden
                className="max-[1100px]:hidden"
              >
                /
              </Kbd>
            ) : null}
            <RawToggle
              pressed={false}
              onToggle={() => void navigate(browseHref({ source, q, raw: true }))}
            />
            {trailing}
            {clear}
          </InputGroupAddon>
        </InputGroup>
        {options.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={m.search_suggestions_label()}
            className="absolute top-full left-0 z-50 mt-1 max-h-[360px] w-full overflow-auto rounded-[10px] border bg-card p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.6)]"
          >
            {options.map((tag, index) => (
              <li
                key={tag.name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-xs px-2.5 py-1.5 text-sm",
                  index === active
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
                // The input keeps focus, so a click must not blur it before the pick lands.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(tag);
                }}
              >
                <span
                  aria-hidden
                  className={cn("size-1.5 shrink-0 rounded-full", categoryDot[tag.category])}
                />
                <span className="min-w-0 flex-1 break-words">{tagLabel(tag.name)}</span>
                {tag.postCount === null ? null : (
                  <span className="shrink-0 font-mono text-[11px] text-subtle">
                    {formatCompact(tag.postCount)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {options.length === 0 && (draftIssues[0] || (blocked && budget.full) || (draft === "" && joinable)) ? (
          <div
            role="status"
            className="absolute top-full left-0 z-50 mt-1 w-full rounded-[10px] border bg-card px-3 py-2 text-xs shadow-[0_10px_40px_rgba(0,0,0,0.6)]"
          >
            {draftIssues[0] ? (
              <p className="text-destructive">
                {m.search_invalid_hint({ reason: invalidMessage[draftIssues[0].reason]() })}
              </p>
            ) : blocked && budget.full ? (
              <BudgetNote
                name={sourceName}
                budget={budget}
              />
            ) : joinable ? (
              <SpaceHint
                window={joinable}
                onApply={() => {
                  go(applyJoin(query, joinable));
                }}
              />
            ) : null}
          </div>
        ) : null}
      </form>
    </div>
  );
}

function RawToggle({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      data-attr="search-raw-toggle"
      aria-pressed={pressed}
      title={m.search_raw_hint()}
      onClick={onToggle}
      className={cn(
        "h-6 shrink-0 rounded-full px-2 font-mono text-[10.5px] tracking-wide uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        pressed
          ? "bg-primary text-primary-foreground"
          : "text-subtle hover:bg-secondary hover:text-foreground max-[1100px]:hidden"
      )}
    >
      {m.search_raw_label()}
    </button>
  );
}
