import { normalize } from "./compile";
import { parse } from "./parse";
import { serializeTerm } from "./serialize";

/**
 * The identity of a followed search. Two Accounts who type the same thing in a different order or case follow
 * the same key, so the poller reads the Source once for both. Raw text is only whitespace-normalized: it is the
 * Source's own syntax and not ours to reinterpret.
 */
export function followKey(q: string, raw: boolean): string {
  if (raw) {
    return `raw:${q.trim().replace(/\s+/g, " ")}`;
  }

  const terms = normalize(parse(q).query).map((term) => serializeTerm(term));

  return `q:${[...new Set(terms)].toSorted().join(" ")}`;
}
