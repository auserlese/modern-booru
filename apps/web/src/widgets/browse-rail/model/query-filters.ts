import {
  type Query,
  type Term,
  addTerm,
  parse,
  serialize,
  serializeTerm,
  tagTerm,
} from "@nocturne/query";

export type RatingLevel = "all" | "safe" | "sensitive";

export const MAX_SCORE = 400;

const levelValues: Record<Exclude<RatingLevel, "all">, readonly string[]> = {
  safe: ["g"],
  sensitive: ["g", "s"],
};

const isRatingFilter = (term: Term) => term.kind === "set" && term.key === "rating";
const isScoreFilter = (term: Term) => term.kind === "numeric" && term.key === "score";

const without = (query: Query, drop: (term: Term) => boolean): Query => ({
  terms: query.terms.filter((term) => !drop(term)),
});

/** The sidebar edits the search as text, so every change goes through the Query the user can also type. */
export function readQuery(q: string): Query {
  return parse(q).query;
}

export function ratingLevel(query: Query): RatingLevel {
  const term = query.terms.find((item) => item.kind === "set" && item.key === "rating" && item.mode === "and");

  if (term?.kind !== "set") {
    return "all";
  }

  const values = term.values.join(",");

  if (values === levelValues.safe.join(",")) {
    return "safe";
  }

  return values === levelValues.sensitive.join(",") ? "sensitive" : "all";
}

export function withRating(query: Query, level: RatingLevel): string {
  const base = without(query, isRatingFilter);

  if (level === "all") {
    return serialize(base);
  }

  return serialize(
    addTerm(base, { kind: "set", mode: "and", key: "rating", values: levelValues[level] })
  );
}

export function minScore(query: Query): number {
  const term = query.terms.find(
    (item) => item.kind === "numeric" && item.key === "score" && item.mode === "and"
  );

  return term?.kind === "numeric" && term.test.kind === "cmp" && term.test.op === ">="
    ? term.test.value
    : 0;
}

export function withMinScore(query: Query, score: number): string {
  const base = without(query, isScoreFilter);

  if (score <= 0) {
    return serialize(base);
  }

  return serialize(
    addTerm(base, {
      kind: "numeric",
      mode: "and",
      key: "score",
      test: { kind: "cmp", op: ">=", value: score },
    })
  );
}

export type TagState = "none" | "included" | "excluded";

export function tagState(query: Query, name: string): TagState {
  const text = serializeTerm(tagTerm(name));
  const excluded = serializeTerm(tagTerm(name, "not"));

  if (query.terms.some((term) => serializeTerm(term) === text)) {
    return "included";
  }

  return query.terms.some((term) => serializeTerm(term) === excluded) ? "excluded" : "none";
}

const sameTag = (term: Term, name: string) =>
  term.kind === "tag" && serializeTerm(term).replace(/^[-~]/, "") === serializeTerm(tagTerm(name));

export const withTag = (query: Query, name: string) =>
  serialize(addTerm(without(query, (term) => sameTag(term, name)), tagTerm(name)));

export const withoutTag = (query: Query, name: string) =>
  serialize(addTerm(without(query, (term) => sameTag(term, name)), tagTerm(name, "not")));

export const clearTag = (query: Query, name: string) =>
  serialize(without(query, (term) => sameTag(term, name)));

export const onlyTag = (name: string) => serialize({ terms: [tagTerm(name)] });

/** Everything the sidebar can set, gone; an `order:` stays because the sort is not a filter. */
export const resetFilters = (query: Query) =>
  serialize({ terms: query.terms.filter((term) => term.kind === "order") });

export const hasFilters = (query: Query) => query.terms.some((term) => term.kind !== "order");
