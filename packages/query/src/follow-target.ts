import { parse } from "./parse";

export type FollowTargetOf<TSource extends string> = {
  source: TSource;
  kind: "tag" | "search";
  q: string;
  raw: boolean;
};

/**
 * What a lone search is: one required tag with no wildcard follows as a tag, anything else as a search.
 * Raw text is the Source's own syntax, so it is only ever a search.
 */
export function followTargetOf<TSource extends string>(
  source: TSource,
  q: string,
  raw: boolean
): FollowTargetOf<TSource> | null {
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
