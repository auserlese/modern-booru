import { type Query, type Term, serializeTerm, tagTerm } from "@unibooru/query";

/** A run of required tags that may be one tag whose name has spaces typed in it. */
export type JoinWindow = {
  /** Index of the first term of the run in the Query. */
  start: number;
  /** How many terms. */
  length: number;
  /** The run joined the way the Source spells it: the words with underscores between them. */
  name: string;
};

const MIN_RUN = 2;
const MAX_RUN = 5;

function plainTag(term: Term): term is Extract<Term, { kind: "tag" }> {
  return term.kind === "tag" && term.mode === "and" && !term.name.includes("*");
}

/**
 * Every run of two to five neighbouring required tags, longest first. Boorus separate tags with a space and join a
 * name's words with underscores, so `kurabi (neijitsu biyori)` is three tags where `kurabi_(neijitsu_biyori)` was meant.
 */
export function joinCandidates(query: Query): JoinWindow[] {
  const windows: JoinWindow[] = [];

  for (let start = 0; start < query.terms.length; start += 1) {
    for (
      let length = MIN_RUN;
      length <= MAX_RUN && start + length <= query.terms.length;
      length += 1
    ) {
      const run = query.terms.slice(start, start + length);

      if (!run.every(plainTag)) {
        break;
      }

      windows.push({ start, length, name: run.map((term) => term.name).join("_") });
    }
  }

  return windows.toSorted((a, b) => b.length - a.length || b.start - a.start);
}

/** The Query with the run replaced by the one tag, at the place the run started; a copy already there is kept once. */
export function applyJoin(query: Query, window: JoinWindow): Query {
  const joined = tagTerm(window.name);
  const terms = [
    ...query.terms.slice(0, window.start),
    joined,
    ...query.terms.slice(window.start + window.length),
  ];
  const seen = new Set<string>();

  return {
    terms: terms.filter((term) => {
      const key = serializeTerm(term);

      return seen.has(key) ? false : (seen.add(key), true);
    }),
  };
}
