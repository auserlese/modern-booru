import { parse, removeTermAt, replaceTermAt, serialize, serializeTerm } from "@nocturne/query";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";

import { autocompleteQuery } from "~/entities/tag";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { type BrowseParams, browseHref } from "~/shared/lib/routes";

/**
 * A search with no posts: a spelling fix when the Source knows a tag by a nearby name, and the way back to
 * results by dropping one term. Rows carry no post count: asking the Source for each would cost a request per term.
 */
export function EmptyResults({ search }: { search: BrowseParams }) {
  const navigate = useNavigate();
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
  const removable = terms.flatMap((term, index) => (term.kind === "invalid" ? [] : [{ term, index }]));
  const query = { terms };

  const go = (q: string) => {
    void navigate(browseHref({ ...search, q }));
  };

  return (
    <div
      data-testid="empty-results"
      className="mx-auto my-14 flex max-w-[460px] flex-col gap-3"
    >
      <p className="text-[17px] font-semibold">{m.empty_title()}</p>
      <p className="text-[13px] leading-normal text-subtle">{m.grid_empty_body()}</p>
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
                    go(serialize(removeTermAt(query, index)));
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
