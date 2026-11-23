import { type NumberTest, type NumericKey, type Term, isWildcard } from "./ast";

/** What local filtering can see of a Post. Anything not listed here cannot be decided after the fetch. */
export type MatchablePost = {
  /** The Source's own numeric id. */
  readonly id: number;
  readonly tags: readonly string[];
  readonly score: number;
  readonly favs: number | null;
  readonly width: number;
  readonly height: number;
  readonly rating: string;
};

/** Metatags a fetched Post carries the data for. `comments`, `pool` and `type` are decided only by the Source. */
export function canDecideLocally(term: Term): boolean {
  switch (term.kind) {
    case "tag":
      return true;
    case "numeric":
      return term.key !== "comments" && term.key !== "pool";
    case "set":
      return term.key === "rating";
    default:
      return false;
  }
}

function testNumber(test: NumberTest, value: number): boolean {
  if (test.kind === "range") {
    return (test.min === null || value >= test.min) && (test.max === null || value <= test.max);
  }

  switch (test.op) {
    case "=":
      return value === test.value;
    case ">":
      return value > test.value;
    case ">=":
      return value >= test.value;
    case "<":
      return value < test.value;
    default:
      return value <= test.value;
  }
}

function numericValue(post: MatchablePost, key: NumericKey): number | null {
  switch (key) {
    case "score":
      return post.score;
    case "favs":
      return post.favs;
    case "width":
      return post.width;
    case "height":
      return post.height;
    case "id":
      return post.id;
    default:
      return null;
  }
}

const wildcardCache = new Map<string, RegExp>();

function wildcardPattern(name: string): RegExp {
  let pattern = wildcardCache.get(name);

  if (!pattern) {
    const source = name
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`))
      .join(".*");

    pattern = new RegExp(`^${source}$`);
    wildcardCache.set(name, pattern);
  }

  return pattern;
}

/** Whether the term's condition holds for the post, ignoring its mode. Undecidable terms throw: callers filter with `canDecideLocally`. */
function holds(term: Term, post: MatchablePost): boolean {
  switch (term.kind) {
    case "tag":
      return isWildcard(term.name)
        ? post.tags.some((tag) => wildcardPattern(term.name).test(tag))
        : post.tags.includes(term.name);
    case "numeric": {
      const value = numericValue(post, term.key);

      return value !== null && testNumber(term.test, value);
    }
    case "set":
      return term.values.includes(post.rating);
    default:
      return true;
  }
}

/**
 * The full meaning of a Query on one Post: every required term holds, no excluded term holds, and at least one
 * `~` term holds when there are any. Terms the data cannot decide (see `canDecideLocally`) are skipped, so
 * callers only pass terms that passed that check.
 */
export function matches(post: MatchablePost, terms: readonly Term[]): boolean {
  let sawOr = false;
  let anyOr = false;

  for (const term of terms) {
    if (term.kind === "order" || term.kind === "invalid" || !canDecideLocally(term)) {
      continue;
    }

    const hit = holds(term, post);

    if (term.mode === "and" && !hit) {
      return false;
    }

    if (term.mode === "not" && hit) {
      return false;
    }

    if (term.mode === "or") {
      sawOr = true;
      anyOr ||= hit;
    }
  }

  return !sawOr || anyOr;
}
