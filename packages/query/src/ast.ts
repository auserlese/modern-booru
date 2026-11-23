/** How a term takes part in the Query: required, excluded (`-`), or one of an any-of group (`~`). */
export type Mode = "and" | "not" | "or";

export type CompareOp = "=" | ">" | ">=" | "<" | "<=";

/** A number test as typed: `>50`, `5`, `10..20`, `10..`, `..20`. A range keeps at least one bound. */
export type NumberTest =
  | { readonly kind: "cmp"; readonly op: CompareOp; readonly value: number }
  | { readonly kind: "range"; readonly min: number | null; readonly max: number | null };

export const numericKeys = ["score", "favs", "comments", "width", "height", "id", "pool"] as const;
export type NumericKey = (typeof numericKeys)[number];

export const setKeys = ["rating", "type"] as const;
export type SetKey = (typeof setKeys)[number];

export const ratingValues = ["g", "s", "q", "e"] as const;
export const typeValues = ["jpg", "png", "gif", "webp", "avif", "webm", "mp4", "zip"] as const;

/** Allowed values of each set metatag, in canonical order. */
export const setValues: Record<SetKey, readonly string[]> = {
  rating: ratingValues,
  type: typeValues,
};

export const orderFields = [
  "id",
  "score",
  "favs",
  "comments",
  "width",
  "height",
  "random",
] as const;
export type OrderField = (typeof orderFields)[number];
export type OrderDirection = "asc" | "desc";

export type TagTerm = { readonly kind: "tag"; readonly mode: Mode; readonly name: string };

export type NumericTerm = {
  readonly kind: "numeric";
  readonly mode: Mode;
  readonly key: NumericKey;
  readonly test: NumberTest;
};

export type SetTerm = {
  readonly kind: "set";
  readonly mode: Mode;
  readonly key: SetKey;
  readonly values: readonly string[];
};

export type OrderTerm = {
  readonly kind: "order";
  readonly field: OrderField;
  readonly dir: OrderDirection;
};

/** Why a piece of text is not a term. The UI maps each code to its own message. */
export type InvalidReason =
  | "empty_term"
  | "unterminated_quote"
  | "stray_quote"
  | "bad_prefix"
  | "bare_wildcard"
  | "bad_number"
  | "bad_range"
  | "bad_operator"
  | "empty_value"
  | "unknown_value"
  | "wildcard_in_metatag"
  | "negated_order";

export type InvalidTerm = {
  readonly kind: "invalid";
  readonly reason: InvalidReason;
  /** The text as typed, so the serializer can give it back untouched. */
  readonly text: string;
};

export type Term = TagTerm | NumericTerm | SetTerm | OrderTerm | InvalidTerm;

/** Terms in the order the user wrote them. Meaning does not depend on order, except that the last `order:` wins. */
export type Query = { readonly terms: readonly Term[] };

/** Half-open character range `[start, end)` in the parsed text. */
export type Span = { readonly start: number; readonly end: number };

export const orderDefaultDirection: Record<OrderField, OrderDirection> = {
  id: "asc",
  score: "desc",
  favs: "desc",
  comments: "desc",
  width: "desc",
  height: "desc",
  random: "desc",
};

export function isWildcard(name: string): boolean {
  return name.includes("*");
}
