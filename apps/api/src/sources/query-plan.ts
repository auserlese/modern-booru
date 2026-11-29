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
};

export type PlanInput = {
  q: string;
  raw: boolean;
  safe: boolean;
  capabilities: Parameters<typeof compile>[1];
  /** Aliases, implications and counts for tag names. Only called when the Query has to be split. */
  knowledge: (names: string[]) => Promise<TagKnowledge>;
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
      `This search needs terms only the Source can decide, and it allows ${error.limit ?? "no"} at a time.`,
      { terms: texts(error.terms) }
    );
  }

  return new SourceError("unsupported_query", "The Source cannot do part of this search.", {
    terms: texts(error.terms),
  });
}

/** Compiles the request's Query for the Source, or passes the text through untouched in raw mode. */
export async function planQuery(input: PlanInput): Promise<RequestPlan> {
  if (input.raw) {
    return { raw: true, upstream: input.q.trim(), local: [], empty: false };
  }

  const { query } = parse(input.q);
  const narrowed = input.safe ? restrictRatings(query, safeRatings) : query;

  if (!narrowed) {
    return { raw: false, upstream: "", local: [], empty: true };
  }

  let result = compile(narrowed, input.capabilities);

  // Only a split Query benefits from what the Source knows about its tags, so the lookups are not paid otherwise.
  const split = result.ok ? result.plan.local.length > 0 : result.error.kind === "unplaceable";

  if (split) {
    const known = await input.knowledge(relationNames(narrowed)).catch((error: unknown) => {
      if (error instanceof SourceError) {
        return null;
      }

      throw error;
    });

    if (known) {
      result = compile(applyRelations(narrowed, known), input.capabilities, {
        tagCounts: new Map(Object.entries(known.counts)),
      });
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
