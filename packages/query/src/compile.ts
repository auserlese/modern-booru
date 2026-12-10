import { type InvalidTerm, type Mode, type Query, type Term, isWildcard } from "./ast";
import type { MetaKey, QueryCapabilities } from "./capabilities";
import { canDecideLocally } from "./match";
import { serializeNumberTest, serializeTerm } from "./serialize";

/** The Query split for one Source: what it is asked, and what is decided on each fetched page. */
export type Plan = {
  /** Terms the Source evaluates, in the order written. */
  readonly upstream: readonly Term[];
  /** Terms applied to fetched Posts. Posts the Source returns that fail them are dropped. */
  readonly local: readonly Term[];
  /** `upstream` in the Source's own syntax. */
  readonly upstreamText: string;
  /**
   * More is sent than `tagLimit` allows a reader without a Credential. Only with `overLimit: "source"`: the Source
   * may refuse it, so relations that could shorten the Query are worth looking up.
   */
  readonly overLimit: boolean;
};

export type PlanError =
  | { readonly kind: "invalid"; readonly terms: readonly InvalidTerm[] }
  | {
      readonly kind: "unplaceable";
      /** `tag_limit`: the Source cannot take them and only the Source can decide them. `unsupported`: neither can. */
      readonly reason: "tag_limit" | "unsupported";
      readonly terms: readonly Term[];
      readonly limit: number | null;
    };

export type CompileResult =
  | { readonly ok: true; readonly plan: Plan }
  | { readonly ok: false; readonly error: PlanError };

export type CompileHints = {
  /** Known post counts, so the rarest tags are the ones sent upstream when the limit forces a choice. */
  readonly tagCounts?: ReadonlyMap<string, number>;
};

function metaKeyOf(term: Term): MetaKey | null {
  return term.kind === "numeric" || term.kind === "set" ? term.key : null;
}

function cost(term: Term, caps: QueryCapabilities): number {
  const key = metaKeyOf(term);

  if (term.kind === "order" || (key !== null && caps.freeMetatags.includes(key))) {
    return 0;
  }

  // A rating sent as exclusions spends one slot per exclusion.
  return Math.max(1, (toUpstream(term, caps)?.split(" ").length ?? 1));
}

type RatingLetter = "g" | "s" | "q" | "e";

const allRatings: readonly RatingLetter[] = ["g", "s", "q", "e"];

function isRatingLetter(value: string): value is RatingLetter {
  return allRatings.some((letter) => letter === value);
}

/** A `rating:` term in the Source's spelling, or null when the Source cannot say it in one go. */
function ratingToUpstream(
  term: Extract<Term, { kind: "set" }>,
  config: NonNullable<QueryCapabilities["rating"]>
): string | null {
  const spelled = new Set(
    term.values.flatMap((value) => (isRatingLetter(value) ? (config.values[value] ?? []) : []))
  );
  const every = new Set(Object.values(config.values));

  if (spelled.size === 0 || term.mode === "or") {
    return null;
  }

  if (spelled.size === 1 || (config.list && term.mode === "and")) {
    const text = [...spelled].join(",");

    return `${term.mode === "not" ? "-" : ""}rating:${text}`;
  }

  // Several ratings without a list syntax: required means "none of the others", excluded means each one.
  const targets = term.mode === "and" ? [...every].filter((name) => !spelled.has(name)) : [...spelled];

  return targets.length === 0 || targets.length === every.size
    ? null
    : targets.map((name) => `-rating:${name}`).join(" ");
}

/** The term in the Source's spelling, or null when the Source cannot evaluate it. */
function toUpstream(term: Term, caps: QueryCapabilities): string | null {
  switch (term.kind) {
    case "tag": {
      if ((term.mode === "or" && !caps.or) || (isWildcard(term.name) && !caps.wildcards)) {
        return null;
      }

      if (term.mode === "or" && isWildcard(term.name) && caps.orWildcards === false) {
        return null;
      }

      return `${prefixOf(term.mode)}${term.name}`;
    }
    case "numeric":
    case "set": {
      if (term.kind === "set" && term.key === "rating" && caps.rating) {
        return ratingToUpstream(term, caps.rating);
      }

      const name = caps.metatags[term.key];

      if (name === undefined || (term.mode === "or" && !caps.or)) {
        return null;
      }

      const value =
        term.kind === "numeric" ? serializeNumberTest(term.test) : term.values.join(",");

      return `${prefixOf(term.mode)}${name}:${value}`;
    }
    case "order": {
      const name = caps.orders[term.field]?.[term.dir];

      return name === undefined ? null : `${caps.orderPrefix ?? "order:"}${name}`;
    }
    default:
      return null;
  }
}

function prefixOf(mode: "and" | "not" | "or"): string {
  return mode === "not" ? "-" : mode === "or" ? "~" : "";
}

/** Same meaning, fewer terms: duplicates go, a lone `~` becomes required, and only the last `order:` stays. */
export function normalize(query: Query): Term[] {
  const seen = new Set<string>();
  const unique = query.terms.filter((term) => {
    const text = serializeTerm(term);

    if (seen.has(text)) {
      return false;
    }

    seen.add(text);
    return true;
  });
  const lastOrder = unique.findLastIndex((term) => term.kind === "order");
  const kept = unique.filter((term, index) => term.kind !== "order" || index === lastOrder);
  const loneOr = kept.filter((term) => modeOf(term) === "or").length === 1;

  return loneOr ? kept.map((term) => (modeOf(term) === "or" ? cycleToAnd(term) : term)) : kept;
}

function modeOf(term: Term): Mode | null {
  return term.kind === "order" || term.kind === "invalid" ? null : term.mode;
}

function cycleToAnd(term: Term): Term {
  return term.kind === "order" || term.kind === "invalid" ? term : { ...term, mode: "and" };
}

type Unit = {
  readonly terms: readonly Term[];
  readonly cost: number;
  readonly upstreamOk: boolean;
  readonly localOk: boolean;
  /** Lower goes upstream first. */
  readonly rank: readonly [number, number];
};

function rankOf(terms: readonly Term[], hints: CompileHints): readonly [number, number] {
  const [first] = terms;

  if (terms.length > 1) {
    return [3, 0];
  }

  if (first?.kind === "tag") {
    const count = hints.tagCounts?.get(first.name) ?? Number.POSITIVE_INFINITY;

    return first.mode === "not" ? [4, 0] : [0, count];
  }

  return first?.kind === "numeric" || first?.kind === "set"
    ? [first.mode === "not" ? 4 : 1, 0]
    : [2, 0];
}

function unitsOf(terms: readonly Term[], caps: QueryCapabilities, hints: CompileHints): Unit[] {
  const orGroup = terms.filter((term) => modeOf(term) === "or");
  const groups: (readonly Term[])[] = [
    ...terms.filter((term) => !orGroup.includes(term)).map((term) => [term]),
    ...(orGroup.length > 0 ? [orGroup] : []),
  ];

  return groups.map((group) => ({
    terms: group,
    cost: group.reduce((sum, term) => sum + cost(term, caps), 0),
    upstreamOk: group.every((term) => toUpstream(term, caps) !== null),
    localOk: group.every(canDecideLocally),
    rank: rankOf(group, hints),
  }));
}

/**
 * Splits a Query for one Source. Every term lands upstream or local, never both and never lost:
 * what the Source cannot express goes local when the fetched Post can decide it, and the rest is a typed error
 * naming the terms, because dropping them would return Posts that do not match what was asked.
 * `~` terms move as one group, since half a group means a different Query.
 *
 * A Source that enforces its own tag limit (`overLimit: "source"`) gets every term it can take and decides; its
 * limit is never worked around by filtering here. Only a limit we had to guess (`overLimit: "local"`) overflows
 * to local filtering.
 */
export function compile(
  query: Query,
  caps: QueryCapabilities,
  hints: CompileHints = {}
): CompileResult {
  const invalidTerms = query.terms.filter((term) => term.kind === "invalid");

  if (invalidTerms.length > 0) {
    return { ok: false, error: { kind: "invalid", terms: invalidTerms } };
  }

  const terms = normalize(query);
  const units = unitsOf(terms, caps, hints);
  const stuck = units.filter((unit) => !unit.upstreamOk && !unit.localOk);

  if (stuck.length > 0) {
    return {
      ok: false,
      error: {
        kind: "unplaceable",
        reason: "unsupported",
        terms: stuck.flatMap((u) => u.terms),
        limit: null,
      },
    };
  }

  const limit = caps.tagLimit ?? Number.POSITIVE_INFINITY;
  const byRank = (a: Unit, b: Unit) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1];
  // Under a guessed limit, units only the Source can decide claim their slots first, then the most selective of the rest.
  const sendAll = caps.overLimit === "source";
  const wanted = units
    .filter((unit) => unit.upstreamOk)
    .toSorted((a, b) => Number(a.localOk) - Number(b.localOk) || byRank(a, b));
  const upstreamUnits = new Set<Unit>();
  const overflow: Unit[] = [];
  let used = 0;

  for (const unit of wanted) {
    if (sendAll || used + unit.cost <= limit) {
      upstreamUnits.add(unit);
      used += unit.cost;
    } else if (!unit.localOk) {
      overflow.push(unit);
    }
  }

  if (overflow.length > 0) {
    return {
      ok: false,
      error: {
        kind: "unplaceable",
        reason: "tag_limit",
        terms: overflow.flatMap((unit) => unit.terms),
        limit: caps.tagLimit,
      },
    };
  }

  const inUpstream = (term: Term) => [...upstreamUnits].some((unit) => unit.terms.includes(term));
  const upstream = terms.filter(inUpstream);
  const local = terms.filter((term) => !inUpstream(term));
  const upstreamText = upstream.flatMap((term) => toUpstream(term, caps) ?? []).join(" ");

  return { ok: true, plan: { upstream, local, upstreamText, overLimit: used > limit } };
}
