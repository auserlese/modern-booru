import { parse } from "@nocturne/query";

import type { FollowKind, SourceId } from "@/shared/api";

export type FollowTarget = { source: SourceId; kind: FollowKind; q: string; raw: boolean };

/**
 * What a lone search is: one required tag with no wildcard follows as a tag, anything else as a search.
 * Raw text is the Source's own syntax, so it is only ever a search.
 */
export function followTargetOf(source: SourceId, q: string, raw: boolean): FollowTarget | null {
  const text = q.trim();

  if (text === "") {
    return null;
  }

  if (!raw) {
    const [only, ...rest] = parse(text).query.terms;

    if (only?.kind === "tag" && only.mode === "and" && rest.length === 0 && !only.name.includes("*")) {
      return { source, kind: "tag", q: only.name, raw: false };
    }
  }

  return { source, kind: "search", q: text, raw };
}

/** A tag taken as it is, with no parsing: a name such as `re:zero` is a tag here, not a metatag. */
export function tagTarget(source: SourceId, name: string): FollowTarget {
  return { source, kind: "tag", q: name, raw: false };
}
