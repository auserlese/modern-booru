import {
  type Query,
  type QueryCapabilities,
  type Term,
  capabilitiesFor,
  danbooruQuery,
  e621Query,
  gelbooruQuery,
  moebooruQuery,
  safebooruQuery,
} from "@unibooru/query";

import type { SourceId } from "~/shared/api";

const CAPS: Record<SourceId, QueryCapabilities> = {
  danbooru: danbooruQuery,
  gelbooru: gelbooruQuery,
  safebooru: safebooruQuery,
  e621: e621Query,
  yandere: moebooruQuery,
  konachan: moebooruQuery,
};

export type TagBudget = {
  /** Terms of the search that count against the Source's limit. */
  used: number;
  /** Most terms the Source takes from this reader, or null for no limit. */
  limit: number | null;
  /** Whether the Source itself refuses more (Danbooru, e621), as opposed to terms we would filter here. */
  hard: boolean;
  /** No room for another counted term. */
  full: boolean;
  /** More terms than the limit allows. */
  over: boolean;
};

/** What one term costs: tags, wildcards, `-` and `~` terms count; `order:` and the Source's free metatags do not. */
export function termCost(term: Term, caps: QueryCapabilities): number {
  if (term.kind === "order" || term.kind === "invalid") {
    return 0;
  }

  if ((term.kind === "numeric" || term.kind === "set") && caps.freeMetatags.includes(term.key)) {
    return 0;
  }

  return 1;
}

/** How much of the Source's tag limit a search uses, so the box can say so before the grid fails. */
export function tagBudget(query: Query, source: SourceId, hasCredential: boolean): TagBudget {
  const caps = capabilitiesFor(CAPS[source], hasCredential);
  const used = query.terms.reduce((sum, term) => sum + termCost(term, caps), 0);
  const limit = caps.tagLimit;

  return {
    used,
    limit,
    hard: caps.overLimit === "source",
    full: limit !== null && used >= limit,
    over: limit !== null && used > limit,
  };
}

/** Whether `term` fits in what is left. A Source that only filters locally never blocks. */
export function canAdd(
  query: Query,
  term: Term,
  source: SourceId,
  hasCredential: boolean
): boolean {
  const caps = capabilitiesFor(CAPS[source], hasCredential);

  if (caps.overLimit !== "source" || caps.tagLimit === null) {
    return true;
  }

  const used = query.terms.reduce((sum, existing) => sum + termCost(existing, caps), 0);

  return used + termCost(term, caps) <= caps.tagLimit;
}
