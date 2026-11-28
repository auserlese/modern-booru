import { type InvalidReason, type Mode, type Term, serializeTerm } from "@nocturne/query";

import { m } from "~/shared/i18n";

export const modeLabel: Record<Mode, () => string> = {
  and: m.search_mode_and,
  or: m.search_mode_or,
  not: m.search_mode_not,
};

export const nextMode: Record<Mode, Mode> = { and: "or", or: "not", not: "and" };

/** The mark in front of a chip's text. Required terms carry none. */
export const modeMark: Record<Mode, string> = { and: "", or: "~", not: "−" };

export const invalidMessage: Record<InvalidReason, () => string> = {
  empty_term: m.search_invalid_empty_term,
  unterminated_quote: m.search_invalid_unterminated_quote,
  stray_quote: m.search_invalid_stray_quote,
  bad_prefix: m.search_invalid_bad_prefix,
  bare_wildcard: m.search_invalid_bare_wildcard,
  bad_number: m.search_invalid_bad_number,
  bad_range: m.search_invalid_bad_range,
  bad_operator: m.search_invalid_bad_operator,
  empty_value: m.search_invalid_empty_value,
  unknown_value: m.search_invalid_unknown_value,
  wildcard_in_metatag: m.search_invalid_wildcard_in_metatag,
  negated_order: m.search_invalid_negated_order,
};

/** The term without its mode mark, as typed in the canonical syntax. */
export function termBody(term: Term): string {
  const text = serializeTerm(term);

  return term.kind === "tag" || term.kind === "numeric" || term.kind === "set"
    ? text.replace(/^[-~]/, "")
    : text;
}
