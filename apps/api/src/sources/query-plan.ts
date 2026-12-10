import {
  type CompileResult,
  type MatchablePost,
  type Term,
  applyRelations,
  compile,
  parse,
  relationNames,
  restrictRatings,
  serializeTerm,
} from "@unibooru/query";
import { safeRatings } from "@unibooru/schemas";

import type { SourcePost, TagKnowledge } from "./adapter";
import { SourceError } from "./errors";

/** What one posts request does with its Query: ask the Source this, then drop Posts that fail `local`. */
export type RequestPlan = {
  raw: boolean;
  /** The Query in the Source's syntax. */
  upstream: string;
  local: readonly Term[];
  /** Safe mode left no rating a required `rating:` term could match, so nothing can be returned. */
  empty: boolean;
  /** Longer than the Source takes from a reader without a key: a Source that enforces its own limit may refuse it. */
  overLimit: boolean;
};

export type PlanInput = {
  q: string;
  raw: boolean;
  safe: boolean;
  capabilities: Parameters<typeof compile>[1];
  /** Aliases, implications and counts for tag names. Only called when the Query has to be split. */
  knowledge: (names: string[], options?: { live: boolean }) => Promise<TagKnowledge>;
};

const texts = (terms: readonly Term[]) => terms.map((term) => serializeTerm(term));

function failure(result: Extract<CompileResult, { ok: false }>): SourceError {
  const { error } = result;

  if (error.kind === "invalid") {
    return new SourceError("invalid_query", "Some terms of this search are not valid.", {
      terms: texts(error.terms),
    });
  }

  if (error.reason === "tag_limit") {
    return new SourceError(
      "tag_limit_exceeded",
      `This search has more terms than the Source allows at a time (${error.limit ?? "none"}).`,
      { terms: texts(error.terms) }
    );
  }

  return new SourceError("unsupported_query", "The Source cannot do part of this search.", {
    terms: texts(error.terms),
  });
}

/** Filtered here, refused, or longer than the Source's limit for a reader without a key: relations might shorten it. */
const isSplit = (candidate: CompileResult) =>
  candidate.ok
    ? candidate.plan.local.length > 0 || candidate.plan.overLimit
    : candidate.error.kind === "unplaceable";

/** Compiles the request's Query for the Source, or passes the text through untouched in raw mode. */
export async function planQuery(input: PlanInput): Promise<RequestPlan> {
  if (input.raw) {
    return { raw: true, upstream: input.q.trim(), local: [], empty: false, overLimit: false };
  }

  const { query } = parse(input.q);
  const narrowed = input.safe ? restrictRatings(query, safeRatings) : query;

  if (!narrowed) {
    return { raw: false, upstream: "", local: [], empty: true, overLimit: false };
  }

  let result = compile(narrowed, input.capabilities);

  // Only a split or over-long Query benefits from what the Source knows about its tags, so the lookups are not paid
  // otherwise. An alias or an implication can bring a search under Danbooru's limit before Danbooru counts it.
  if (isSplit(result)) {
    const names = relationNames(narrowed);
    const lookup = (live: boolean) =>
      input.knowledge(names, { live }).catch((error: unknown) => {
        if (error instanceof SourceError) {
          return null;
        }

        throw error;
      });
    const compileWith = (known: TagKnowledge) =>
      compile(applyRelations(narrowed, known), input.capabilities, {
        tagCounts: new Map(Object.entries(known.counts)),
      });
    let known = await lookup(false);

    if (known) {
      result = compileWith(known);

      // Implications too young to trust were left out; the Source may know of one that makes this Query fit.
      if (known.deferred && isSplit(result)) {
        known = (await lookup(true)) ?? known;
        result = compileWith(known);
      }
    }
  }

  if (!result.ok) {
    throw failure(result);
  }

  return {
    raw: false,
    upstream: result.plan.upstreamText,
    local: result.plan.local,
    empty: false,
    overLimit: result.plan.overLimit,
  };
}

export function toMatchable(post: SourcePost): MatchablePost {
  return {
    id: Number(post.sourceId),
    tags: post.tags.map((tag) => tag.name),
    score: post.score,
    favs: post.favCount,
    width: post.width,
    height: post.height,
    rating: post.rating,
  };
}

export { texts as termTexts };
