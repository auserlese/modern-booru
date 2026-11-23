import { useSearchParams } from "react-router";

import type { SourceId } from "@/shared/api";

import { type BrowseParams, DEFAULT_SOURCE } from "./routes";

const SOURCES: readonly SourceId[] = ["danbooru"];

function isSourceId(value: string | null): value is SourceId {
  return SOURCES.some((source) => source === value);
}

/** The current search, read from the URL so it survives reloads, sharing and Back. */
export function useBrowseParams(): BrowseParams {
  const [params] = useSearchParams();
  const source = params.get("source");

  return {
    source: isSourceId(source) ? source : DEFAULT_SOURCE,
    q: params.get("q") ?? "",
    raw: params.get("raw") === "1",
  };
}
