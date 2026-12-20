import type { Query } from "@unibooru/query";
import { useQueries } from "@tanstack/react-query";

import { autocompleteQuery, tagQuery } from "~/entities/tag";
import type { SourceId } from "~/shared/api";

import { type JoinWindow, joinCandidates } from "./space-hint";

const MAX_CHECKED = 3;

/**
 * A run of terms in the Query that is probably one tag typed with spaces: some word of it is not a tag on the
 * Source, and the same words joined with underscores are. Null while the answers are still coming in.
 */
export function useSpaceHint(source: SourceId, query: Query, enabled: boolean): JoinWindow | null {
  const windows = enabled ? joinCandidates(query) : [];
  const names = [...new Set(windows.flatMap((window) => wordsOf(query, window)))];

  const lookups = useQueries({
    queries: names.map((name) => ({ ...tagQuery(source, name), retry: false })),
  });
  const unknown = new Set(names.filter((_, index) => lookups[index]?.isError));
  const checked = windows
    .filter((window) => wordsOf(query, window).some((name) => unknown.has(name)))
    .slice(0, MAX_CHECKED);

  const matches = useQueries({
    queries: checked.map((window) => ({ ...autocompleteQuery(source, window.name), retry: false })),
  });

  const index = checked.findIndex((window, position) =>
    matches[position]?.data?.some((tag) => tag.name === window.name)
  );

  return checked[index] ?? null;
}

function wordsOf(query: Query, window: JoinWindow): string[] {
  return query.terms
    .slice(window.start, window.start + window.length)
    .flatMap((term) => (term.kind === "tag" ? [term.name] : []));
}
