import { useSearchParams } from "react-router";

import { SOURCE_IDS, type SourceId } from "@/shared/api";

import { type BrowseParams, DEFAULT_SOURCE } from "./routes";

function isSourceId(value: string | null): value is SourceId {
  return SOURCE_IDS.some((source) => source === value);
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
