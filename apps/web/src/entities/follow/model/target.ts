import type { FollowKind, SourceId } from "~/shared/api";

export type FollowTarget = { source: SourceId; kind: FollowKind; q: string; raw: boolean };

/** A tag taken as it is, with no parsing: a name such as `re:zero` is a tag here, not a metatag. */
export function tagTarget(source: SourceId, name: string): FollowTarget {
  return { source, kind: "tag", q: name, raw: false };
}
