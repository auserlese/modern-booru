import type { Mode, Query, Term } from "./ast";
import { serializeTerm } from "./serialize";

const nextMode: Record<Mode, Mode> = { and: "or", or: "not", not: "and" };

/** The mode a click on a chip moves to: and, then or, then not, then and again. Order and invalid terms have none. */
export function cycleMode(term: Term): Term {
  if (term.kind === "order" || term.kind === "invalid") {
    return term;
  }

  return { ...term, mode: nextMode[term.mode] };
}

export function tagTerm(name: string, mode: Mode = "and"): Term {
  return { kind: "tag", mode, name: name.trim().replace(/\s+/g, "_").toLowerCase() };
}

function sameTerm(a: Term, b: Term): boolean {
  return serializeTerm(a) === serializeTerm(b);
}

/** Appends a term unless the same one is already there. An `order:` replaces the previous one. */
export function addTerm(query: Query, term: Term): Query {
  if (term.kind === "order") {
    return { terms: [...query.terms.filter((existing) => existing.kind !== "order"), term] };
  }

  return query.terms.some((existing) => sameTerm(existing, term))
    ? query
    : { terms: [...query.terms, term] };
}

export function removeTermAt(query: Query, index: number): Query {
  return { terms: query.terms.filter((_, position) => position !== index) };
}

export function replaceTermAt(query: Query, index: number, term: Term): Query {
  return { terms: query.terms.map((existing, position) => (position === index ? term : existing)) };
}

export function isEmpty(query: Query): boolean {
  return query.terms.length === 0;
}
