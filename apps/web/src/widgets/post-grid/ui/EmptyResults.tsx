import { parse, removeTermAt, replaceTermAt, serialize, serializeTerm } from "@unibooru/query";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate } from "react-router";

import { usePreferences } from "~/entities/account";
import { autocompleteQuery } from "~/entities/tag";
import { hasMetatag, queryTextProperties, termKind, useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { type BrowseParams, browseHref } from "~/shared/lib/routes";
import { SafeModeCta, SafeModeSignInHint } from "~/shared/ui/components/SafeModeCta";

/**
 * A search with no posts: a spelling fix when the Source knows a tag by a nearby name, and the way back to
 * results by dropping one term. Rows carry no post count: asking the Source for each would cost a request per term.
 */
export function EmptyResults({ search }: { search: BrowseParams }) {
  const navigate = useNavigate();
  const { safeModeEnforced, isAccount } = usePreferences();
  const guestSafe = !safeModeEnforced && !isAccount;
  const capture = useCapture();
  const terms = search.raw ? [] : parse(search.q).query.terms;
  const candidate = terms.findIndex(
    (term) => term.kind === "tag" && term.mode !== "or" && !term.name.includes("*")
  );
  const typed = terms[candidate];
  const name = typed?.kind === "tag" ? typed.name : "";
  const suggestions = useQuery({
    ...autocompleteQuery(search.source, name),
    enabled: name.length >= 2,
  });
  const nearest = suggestions.data?.[0]?.name;
  const known = suggestions.data?.some((tag) => tag.name === name) ?? true;
  const fix = typed?.kind === "tag" && nearest !== undefined && !known ? nearest : null;
  const removable = terms.flatMap((term, index) =>
    term.kind === "invalid" ? [] : [{ term, index }]
  );
  const query = { terms };

  // Safe mode returns only `g`, so a search for another rating is empty by design, not by a typo.
  const beyondSafe =
    (safeModeEnforced || guestSafe) &&
    terms.some(
      (term) =>
        term.kind === "set" &&
        term.key === "rating" &&
        (term.mode === "not"
          ? term.values.includes("g")
          : term.values.some((value) => value !== "g"))
    );

  useEffect(() => {
    capture("search:empty_results_view", {
      ...queryTextProperties(search.q, search.raw),
      source_id: search.source,
      has_metatag: !search.raw && hasMetatag({ terms }),
      search_mode: search.raw ? "raw" : "tag",
    });
    // The search is what is being reported; the parsed terms follow from it.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [capture, search.source, search.q, search.raw]);

  useEffect(() => {
    if (beyondSafe) {
      capture("safety:safe_mode_lock_view", {
        is_account: isAccount,
        safe_mode_locked: safeModeEnforced,
        surface: "empty_results",
      });
    }
  }, [capture, beyondSafe, isAccount, safeModeEnforced]);

  const go = (q: string, removed?: (typeof terms)[number]) => {
    if (removed) {
      capture("search:term_remove", {
        source_id: search.source,
        term_kind: termKind(removed),
        remaining_count: terms.length - 1,
        via: "empty_suggestion",
      });
    }

    capture("search:query_submit", {
      ...queryTextProperties(q, search.raw),
      source_id: search.source,
      search_mode: search.raw ? "raw" : "tag",
      input_method: "empty_suggestion",
    });
    void navigate(browseHref({ ...search, q }));
  };

  return (
    <div
      data-testid="empty-results"
      data-attr="empty-results"
      className="mx-auto my-14 flex max-w-[460px] flex-col gap-3"
    >
      <p className="text-[17px] font-semibold">
        {beyondSafe ? m.empty_safe_title() : m.empty_title()}
      </p>
      <p className="text-[13px] leading-normal text-subtle">
        {beyondSafe ? m.empty_safe_body() : m.grid_empty_body()}
      </p>
      {safeModeEnforced ? <SafeModeCta className="mt-1" /> : null}
      {beyondSafe && guestSafe ? <SafeModeSignInHint /> : null}
      {fix !== null && typed?.kind === "tag" ? (
        <button
          type="button"
          onClick={() => {
            go(serialize(replaceTermAt(query, candidate, { ...typed, name: fix })));
          }}
          className="self-start rounded-lg border border-primary bg-primary/15 px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.empty_did_you_mean()} <b className="font-semibold text-primary">{tagLabel(fix)}</b>?
        </button>
      ) : null}
      {removable.length > 1 ? (
        <>
          <p className="mt-1.5 text-[10.5px] tracking-[0.1em] text-subtle uppercase">
            {m.empty_closest()}
          </p>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {removable.map(({ term, index }) => (
              <li
                key={`${index}:${serializeTerm(term)}`}
                className="border-t first:border-t-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    go(serialize(removeTermAt(query, index)), term);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-[11px] text-left text-[13px] text-muted-foreground outline-none hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span>
                    {m.empty_remove()} <span className="font-mono">{serializeTerm(term)}</span>
                  </span>
                  <span
                    aria-hidden
                    className="text-primary"
                  >
                    {"→"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : terms.length > 0 ? (
        <p className="text-[13px] text-subtle">{m.empty_nothing_close()}</p>
      ) : null}
    </div>
  );
}
