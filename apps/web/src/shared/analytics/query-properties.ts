import { type Query, parse, serialize } from "@unibooru/query";

import type { QueryProperties } from "./events";

/** Longest `query_terms` sent: a pasted wall of text is not a search worth keeping whole. */
const MAX_TERMS_TEXT = 200;

/** What an event says about a Query: the terms as the URL holds them, how many, and whether one names a rating. */
export function queryProperties(query: Query): QueryProperties {
  return {
    query_terms: serialize(query).slice(0, MAX_TERMS_TEXT),
    term_count: query.terms.length,
    has_rating_term: query.terms.some((term) => term.kind === "set" && term.key === "rating"),
  };
}

/** The same for search text (the `q` of the address). A raw search is counted as one term: it is not parsed. */
export function queryTextProperties(q: string, raw: boolean): QueryProperties {
  if (raw) {
    return {
      query_terms: q.slice(0, MAX_TERMS_TEXT),
      term_count: q.trim() === "" ? 0 : 1,
      has_rating_term: /\brating:/i.test(q),
    };
  }

  return queryProperties(parse(q).query);
}

/** Which kind of term a Query term is, for the events that count refining against abandoning. */
export function termKind(
  term: Query["terms"][number]
): "tag" | "rating" | "score" | "meta" | "invalid" {
  if (term.kind === "tag" || term.kind === "invalid") {
    return term.kind;
  }

  if (term.kind === "set" && term.key === "rating") {
    return "rating";
  }

  return term.kind === "numeric" && term.key === "score" ? "score" : "meta";
}

/** Whether the Query holds a term that is not a plain tag (a rating, a score, an order, ...). */
export const hasMetatag = (query: Query): boolean =>
  query.terms.some((term) => term.kind !== "tag");

/** The ratings a Query requires beyond general, which Safe mode never returns. Excluded ones (`-rating:e`) are not asked for. */
export function riskyRatings(query: Query): string[] {
  return query.terms.flatMap((term) =>
    term.kind === "set" && term.key === "rating" && term.mode !== "not"
      ? term.values.filter((value) => value !== "g")
      : []
  );
}
