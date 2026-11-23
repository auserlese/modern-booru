import type { Query, Term } from "./ast";
import { isWildcard } from "./ast";
import { normalize } from "./compile";

/** What a Source knows about tag names. Implications are the full closure: `a -> b` and `b -> c` give `a: [b, c]`. */
export type TagRelations = {
  /** Old name to the name posts actually carry. */
  readonly aliases: Readonly<Record<string, string>>;
  /** A tag to every tag it implies. */
  readonly implications: Readonly<Record<string, readonly string[]>>;
};

export const noRelations: TagRelations = { aliases: {}, implications: {} };

/** Names worth asking a Source about: plain tags, no wildcards. */
export function relationNames(query: Query): string[] {
  return [
    ...new Set(
      query.terms.flatMap((term) =>
        term.kind === "tag" && !isWildcard(term.name) ? [term.name] : []
      )
    ),
  ];
}

function implies(relations: TagRelations, from: string, to: string): boolean {
  return from !== to && (relations.implications[from]?.includes(to) ?? false);
}

/**
 * Renames aliased tags to their canonical name, then drops terms the others already cover: a required tag
 * that another required tag implies, and an excluded tag whose implied tag is excluded too. This saves
 * slots under a tag limit without changing the result set, because posts carry their implied tags.
 */
export function applyRelations(query: Query, relations: TagRelations): Query {
  const renamed: Term[] = query.terms.map((term) =>
    term.kind === "tag" ? { ...term, name: relations.aliases[term.name] ?? term.name } : term
  );
  const terms = normalize({ terms: renamed });
  const names = (mode: "and" | "not") =>
    terms.flatMap((term) => (term.kind === "tag" && term.mode === mode ? [term.name] : []));
  const required = names("and");
  const excluded = names("not");

  return {
    terms: terms.filter((term) => {
      if (term.kind !== "tag") {
        return true;
      }

      if (term.mode === "and") {
        return !required.some((other) => implies(relations, other, term.name));
      }

      if (term.mode === "not") {
        return !excluded.some((other) => implies(relations, term.name, other));
      }

      return true;
    }),
  };
}

/**
 * Narrows every required `rating:` term to the allowed ratings (Safe mode). Null when a required rating term
 * has nothing left, so no Post can match. Excluded and `~` rating terms are left alone, and the caller still
 * filters fetched Posts, so a term this misses cannot let an unsafe Post through.
 */
export function restrictRatings(query: Query, allowed: readonly string[]): Query | null {
  const terms: Term[] = [];

  for (const term of query.terms) {
    if (term.kind === "set" && term.key === "rating" && term.mode === "and") {
      const values = term.values.filter((value) => allowed.includes(value));

      if (values.length === 0) {
        return null;
      }

      terms.push({ ...term, values });
    } else {
      terms.push(term);
    }
  }

  return { terms };
}
