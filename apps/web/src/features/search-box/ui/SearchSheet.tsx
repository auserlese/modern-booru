import {
  type Mode,
  type Query,
  type Term,
  addTerm,
  parse,
  removeTermAt,
  replaceTermAt,
  serialize,
  tagTerm,
} from "@unibooru/query";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useRef, useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router";
import { LuArrowLeft, LuHistory, LuMinus, LuSearch, LuX } from "react-icons/lu";

import { postsQuery } from "~/entities/post";
import { sourcesQuery, useHasCredential } from "~/entities/source";
import { autocompleteQuery, categoryDot, tagQuery } from "~/entities/tag";
import { usePreferences } from "~/entities/account";
import { queryTextProperties, riskyRatings, termKind, useCapture } from "~/shared/analytics";
import type { Tag } from "~/shared/api";
import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatCompact, tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { mergeTagCounts } from "~/shared/lib/tag-counts";
import { useDebounced } from "~/shared/lib/use-debounced";
import { Button } from "~/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";
import { Input } from "~/shared/ui/primitives/input";

import { autocompleteText } from "../model/autocomplete-text";
import { invalidMessage } from "../model/describe-term";
import { recentSearches } from "../model/recent-searches";
import { applyJoin } from "../model/space-hint";
import { canAdd, tagBudget } from "../model/tag-budget";
import { suggestedTags } from "../model/suggested-tags";
import { summarize, termText } from "../model/summarize";
import { useSpaceHint } from "../model/use-space-hint";
import { useVariant } from "../model/use-variant";
import { useVisualViewport } from "../model/use-visual-viewport";
import { BudgetNote } from "./BudgetNote";
import { SheetChip } from "./SheetChip";
import { SpaceHint } from "./SpaceHint";

const ROW =
  "flex min-h-12 w-full items-center gap-3 px-1 text-left text-[15px] outline-none focus-visible:bg-muted";

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-5 first:mt-0">
      <div className="mb-1.5 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-[11px] tracking-[0.1em] text-subtle uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * The full-screen search of a narrow screen. Edits stay in the sheet until the reader submits, so the grid does not
 * reload under a half-built search; Back or the arrow throws them away. The tag limit of the Source is shown and
 * enforced here, before the search can fail.
 */
export function SearchSheet({ source, q, raw }: { source: SourceId; q: string; raw: boolean }) {
  const navigate = useNavigate();
  const capture = useCapture();
  const { preferences, isAccount, safeModeLocked } = usePreferences();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const viewport = useVisualViewport();
  const hasKey = useHasCredential(source);
  const sources = useQuery(sourcesQuery);
  const sourceName = sources.data?.items.find((item) => item.id === source)?.name ?? source;
  const spaceHintOn = useVariant("space-hint");

  const [terms, setTerms] = useState<Query>(() => (raw ? { terms: [] } : parse(q).query));
  const [draft, setDraft] = useState(raw ? q : "");
  const recents = useSyncExternalStore(
    recentSearches.subscribe,
    () => recentSearches.read(source),
    () => recentSearches.read(source)
  );

  const budget = tagBudget(terms, source, hasKey);
  const draftIssues = raw ? [] : parse(draft).issues;
  const wanted = raw ? null : autocompleteText(draft);
  const debounced = useDebounced(wanted?.text ?? "", 200);
  const suggestions = useQuery({
    ...autocompleteQuery(source, debounced),
    enabled: debounced.length >= 2 && wanted !== null,
  });
  const options: readonly Tag[] = wanted?.text === debounced ? (suggestions.data ?? []) : [];
  // The same pages the grid holds: the tags that go with what is on screen, with nothing sent for them.
  const pages = useInfiniteQuery({ ...postsQuery({ source, q, raw }), enabled: false });
  const named = new Set(terms.terms.flatMap((term) => (term.kind === "tag" ? [term.name] : [])));
  const popular = suggestedTags(mergeTagCounts(pages.data?.pages), named);
  const joinable = useSpaceHint(source, terms, spaceHintOn && !raw);

  const close = () => {
    void navigate(-1);
  };

  // The sheet is a history entry of its own, so applying replaces it and the grid's Back still goes where it did.
  const apply = (next: Query | string) => {
    const text = typeof next === "string" ? next : serialize(next);

    const isRaw = raw && typeof next === "string";
    const submitted = typeof next === "string" ? parse(next).query : next;

    capture("search:query_submit", {
      ...queryTextProperties(text, isRaw),
      source_id: source,
      search_mode: isRaw ? "raw" : "tag",
      input_method: "typed",
    });

    const ratings = riskyRatings(submitted);

    if (preferences.safeMode && ratings.length > 0) {
      capture("safety:rating_filter_block", {
        source_id: source,
        requested_rating: ratings.join(","),
        via: "search_term",
        is_account: isAccount,
        safe_mode_locked: safeModeLocked,
      });
    }

    void navigate(browseHref({ source, q: text, raw }), { replace: true });
  };

  /** The Query with the terms that fit in the Source's limit added; the ones that do not are left out. */
  const withTerms = (from: Query, add: readonly Term[]): Query => {
    let next = from;

    for (const term of add) {
      const added = addTerm(next, term);

      if (added === next) {
        continue;
      }

      if (canAdd(next, term, source, hasKey)) {
        next = added;
      }
    }

    return next;
  };

  const add = (...more: Term[]) => {
    setTerms(withTerms(terms, more));
  };

  const pick = (tag: Tag, mode: Mode) => {
    queryClient.setQueryData(tagQuery(source, tag.name).queryKey, tag);
    add(tagTerm(tag.name, mode));
    setDraft("");
    inputRef.current?.focus();
  };

  const submit = () => {
    if (raw) {
      apply(draft.trim());
      return;
    }

    apply(draft.trim() === "" ? terms : withTerms(terms, parse(draft).query.terms));
  };

  const full = budget.limit !== null && budget.hard && budget.full;
  const blockedNote = full || budget.over;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
    >
      <DialogContent
        initialFocus={inputRef}
        style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
        className="top-0 left-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-0 p-0"
      >
        <DialogTitle className="sr-only">{m.search_sheet_title()}</DialogTitle>
        <DialogDescription className="sr-only">{m.search_sheet_description()}</DialogDescription>
        <form
          id={formId}
          role="search"
          className="flex shrink-0 items-center gap-1 border-b px-2 pt-[max(env(safe-area-inset-top),0.5rem)] pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <button
            type="button"
            aria-label={m.search_sheet_back()}
            onClick={close}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <LuArrowLeft
              aria-hidden
              className="size-5"
            />
          </button>
          <div className="relative min-w-0 flex-1">
            <LuSearch
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              type="text"
              autoFocus
              value={draft}
              aria-label={raw ? m.search_label_raw() : m.search_sheet_input_label()}
              aria-invalid={draftIssues.length > 0 || undefined}
              placeholder={raw ? m.search_placeholder_raw() : m.search_sheet_placeholder()}
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              data-attr="search-input"
              className={cn(
                "h-11 rounded-full border-0 bg-muted pr-11 pl-10 text-base",
                raw && "font-mono",
                draftIssues.length > 0 && "text-destructive"
              )}
              onChange={(event) => {
                const value = event.target.value;
                const open = (value.match(/"/g) ?? []).length % 2 === 1;

                // A space ends a term, as it does on the desktop; a quote in progress keeps its spaces.
                if (!raw && /\s$/.test(value) && !open && value.trim() !== "") {
                  setTerms(withTerms(terms, parse(value).query.terms));
                  setDraft("");
                } else {
                  setDraft(value);
                }
              }}
            />
            {draft === "" ? null : (
              <button
                type="button"
                aria-label={m.search_sheet_clear_text()}
                onClick={() => {
                  setDraft("");
                  inputRef.current?.focus();
                }}
                className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <LuX aria-hidden />
              </button>
            )}
          </div>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {raw ? (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>{m.search_raw_hint()}</p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-11"
                onClick={() => {
                  void navigate(browseHref({ source, q, raw: false }), { replace: true });
                }}
              >
                {m.search_sheet_leave_raw()}
              </Button>
            </div>
          ) : (
            <>
              {options.length > 0 ? (
                <ul
                  aria-label={m.search_suggestions_label()}
                  className="mb-4 divide-y"
                >
                  {options.map((tag) => (
                    <li
                      key={tag.name}
                      className="flex items-center"
                    >
                      <button
                        type="button"
                        disabled={full}
                        onClick={() => {
                          pick(tag, wanted?.mode ?? "and");
                        }}
                        className={cn(ROW, "min-w-0 flex-1 disabled:opacity-50")}
                      >
                        <span
                          aria-hidden
                          className={cn("size-2 shrink-0 rounded-full", categoryDot[tag.category])}
                        />
                        <span className="min-w-0 flex-1 break-words">{tagLabel(tag.name)}</span>
                        {tag.postCount === null ? null : (
                          <span className="shrink-0 font-mono text-xs text-subtle">
                            {formatCompact(tag.postCount)}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={full}
                        aria-label={m.refine_exclude({ tag: tagLabel(tag.name) })}
                        onClick={() => {
                          pick(tag, "not");
                        }}
                        className="flex size-12 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-destructive focus-visible:bg-muted disabled:opacity-50"
                      >
                        <LuMinus aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {draftIssues[0] ? (
                <p
                  role="status"
                  className="mb-3 text-sm text-destructive"
                >
                  {m.search_invalid_hint({ reason: invalidMessage[draftIssues[0].reason]() })}
                </p>
              ) : null}

              <Section
                title={m.search_sheet_selected()}
                action={
                  budget.limit === null ? null : (
                    <span
                      data-full={budget.full || undefined}
                      className={cn(
                        "font-mono text-xs text-muted-foreground tabular-nums",
                        budget.full && "text-warning"
                      )}
                    >
                      {m.search_budget_used({
                        source: sourceName,
                        used: budget.used,
                        limit: budget.limit,
                      })}
                    </span>
                  )
                }
              >
                {terms.terms.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{m.search_sheet_none()}</p>
                ) : (
                  <ul
                    aria-label={m.search_chips_label()}
                    className="flex flex-wrap gap-2"
                  >
                    {terms.terms.map((term, index) => (
                      <SheetChip
                        // The Query is the list, so position is identity.
                        // oxlint-disable-next-line react/no-array-index-key
                        key={`${index}:${serialize({ terms: [term] })}`}
                        term={term}
                        source={source}
                        onMode={(mode) => {
                          if (term.kind !== "order" && term.kind !== "invalid") {
                            setTerms(replaceTermAt(terms, index, { ...term, mode }));
                          }
                        }}
                        onRemove={() => {
                          capture("search:term_remove", {
                            source_id: source,
                            term_kind: termKind(term),
                            remaining_count: terms.terms.length - 1,
                            via: "chip",
                          });
                          setTerms(removeTermAt(terms, index));
                        }}
                      />
                    ))}
                  </ul>
                )}
                {blockedNote ? (
                  <div
                    role="status"
                    className="mt-2 text-sm"
                  >
                    <BudgetNote
                      name={sourceName}
                      budget={budget}
                    />
                  </div>
                ) : null}
                {joinable ? (
                  <div
                    role="status"
                    className="mt-3 rounded-xl border bg-card p-3 text-sm"
                  >
                    <SpaceHint
                      window={joinable}
                      onApply={() => {
                        setTerms(applyJoin(terms, joinable));
                      }}
                    />
                  </div>
                ) : null}
              </Section>

              {options.length === 0 && draft.trim() === "" ? (
                <>
                  {recents.filter((text) => text !== q).length > 0 ? (
                    <Section
                      title={m.search_sheet_recent()}
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            recentSearches.clear(source);
                          }}
                          className="min-h-8 rounded-md px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                        >
                          {m.search_sheet_recent_clear()}
                        </button>
                      }
                    >
                      <ul className="divide-y">
                        {recents
                          .filter((text) => text !== q)
                          .map((text) => (
                            <li key={text}>
                              <button
                                type="button"
                                onClick={() => {
                                  apply(text);
                                }}
                                className={ROW}
                              >
                                <LuHistory
                                  aria-hidden
                                  className="shrink-0 text-muted-foreground"
                                />
                                <span className="min-w-0 flex-1 truncate">
                                  {summarizeAll(text)}
                                </span>
                              </button>
                            </li>
                          ))}
                      </ul>
                    </Section>
                  ) : null}

                  {popular.length > 0 ? (
                    <Section title={m.search_sheet_popular()}>
                      <ul className="flex flex-wrap gap-2">
                        {popular.map((tag) => (
                          <li
                            key={tag.name}
                            className="flex items-stretch overflow-hidden rounded-full border bg-card"
                          >
                            <button
                              type="button"
                              disabled={full}
                              onClick={() => {
                                add(tagTerm(tag.name));
                              }}
                              className="flex min-h-11 items-center gap-2 pr-2 pl-3.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 disabled:opacity-50"
                            >
                              <span
                                aria-hidden
                                className={cn(
                                  "size-2 shrink-0 rounded-full",
                                  categoryDot[tag.category]
                                )}
                              />
                              {tagLabel(tag.name)}
                            </button>
                            <button
                              type="button"
                              disabled={full}
                              aria-label={m.refine_exclude({ tag: tagLabel(tag.name) })}
                              onClick={() => {
                                add(tagTerm(tag.name, "not"));
                              }}
                              className="flex w-11 items-center justify-center border-l text-muted-foreground outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 disabled:opacity-50"
                            >
                              <LuMinus aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Section>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </div>

        <div className="flex shrink-0 gap-2 border-t bg-card p-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          {terms.terms.length > 0 && !raw ? (
            <Button
              type="button"
              variant="outline"
              className="h-12 px-4 text-[15px]"
              onClick={() => {
                setTerms({ terms: [] });
              }}
            >
              {m.search_sheet_clear_all()}
            </Button>
          ) : null}
          <Button
            type="submit"
            form={formId}
            className="h-12 flex-1 text-[15px]"
          >
            {m.search_sheet_apply()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function summarizeAll(text: string): string {
  return parse(text).query.terms.map(termText).join(" ") || summarize(text, true);
}
