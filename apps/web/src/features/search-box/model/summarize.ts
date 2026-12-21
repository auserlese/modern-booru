import { type Query, parse } from "@unibooru/query";

import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";

import { modeMark, termBody } from "./describe-term";

/** Longest spelled-out summary the closed bar of a phone has room for; a longer one is counted. */
const MAX_NAMED_LENGTH = 16;

/** One term as a reader says it: words, with a `−` or `~` in front of an excluded or any-of one. */
export function termText(term: Query["terms"][number]): string {
  if (term.kind === "order" || term.kind === "invalid") {
    return term.kind === "invalid" ? term.text : termBody(term);
  }

  const body = term.kind === "tag" ? tagLabel(termBody(term)) : termBody(term);

  return `${modeMark[term.mode]}${body}`;
}

/** What the closed search bar says about the search: the tags when they are short enough to read, else how many. Empty for no search. */
export function summarize(q: string, raw: boolean): string {
  if (raw) {
    return q.trim();
  }

  const { terms } = parse(q).query;
  const shown = terms.filter((term) => term.kind !== "order");

  if (shown.length === 0) {
    return "";
  }

  const named = shown.map(termText).join(" · ");

  return named.length <= MAX_NAMED_LENGTH ? named : m.search_summary_count({ count: shown.length });
}
