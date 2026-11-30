import {
  type Query,
  type Term,
  addTerm,
  parse,
  serialize,
  serializeTerm,
  tagTerm,
} from "@unibooru/query";

export const RATING_LEVELS = ["all", "safe", "sensitive", "questionable", "explicit"] as const;

export type RatingLevel = (typeof RATING_LEVELS)[number];

/** Safe and Sensitive are "up to" levels; Questionable and Explicit pick only that rating. */
const levelValues: Record<Exclude<RatingLevel, "all">, readonly string[]> = {
  safe: ["g"],
  sensitive: ["g", "s"],
  questionable: ["q"],
  explicit: ["e"],
};

export const isRatingLevel = (value: string): value is RatingLevel => RATING_LEVELS.some((level) => level === value);

/** With Safe mode on the server never returns questionable or explicit posts, so those levels are not offered. */
export const ratingLevelsFor = (safeMode: boolean): readonly RatingLevel[] =>
  safeMode ? RATING_LEVELS.slice(0, 3) : RATING_LEVELS;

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
  const match = Object.entries(levelValues).find(([, list]) => list.join(",") === values);

  return match && isRatingLevel(match[0]) ? match[0] : "all";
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

/** The bounds of the score filter. `null` is open: the data shape of the Min and Max fields. */
export type ScoreBounds = { min: number | null; max: number | null };

export function scoreBounds(query: Query): ScoreBounds {
  const open: ScoreBounds = { min: null, max: null };
  const term = query.terms.find((item) => item.kind === "numeric" && item.key === "score" && item.mode === "and");

  if (term?.kind !== "numeric") {
    return open;
  }

  const { test } = term;

  if (test.kind === "range") {
    return { min: test.min, max: test.max };
  }

  if (test.kind === "cmp" && test.op === ">=") {
    return { min: test.value, max: null };
  }

  return test.kind === "cmp" && test.op === "<=" ? { min: null, max: test.value } : open;
}

/** A lone minimum stays `score:>=N`, so links made before the Max field keep their shape. */
export function withScoreBounds(query: Query, { min, max }: ScoreBounds): string {
  const base = without(query, isScoreFilter);

  if (min === null && max === null) {
    return serialize(base);
  }

  const test =
    max === null && min !== null
      ? ({ kind: "cmp", op: ">=", value: min } as const)
      : ({ kind: "range", min, max } as const);

  return serialize(addTerm(base, { kind: "numeric", mode: "and", key: "score", test }));
}

/** How many of the menu's filters are set: the number on its button. */
export function menuFilterCount(query: Query): number {
  const { min, max } = scoreBounds(query);

  return Number(min !== null || max !== null) + Number(ratingLevel(query) !== "all");
}

/** Resets the menu's filters only. The tags and the sort stay. */
export const withoutMenuFilters = (query: Query) =>
  serialize(without(query, (term) => isRatingFilter(term) || isScoreFilter(term)));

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
