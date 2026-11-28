import { useEffect } from "react";
import { useParams, useSearchParams } from "react-router";

import { lastSource } from "~/shared/storage";

import { type BrowseParams, DEFAULT_SOURCE, isSourceId } from "./routes";

/** The current search, read from the URL so it survives reloads, sharing and Back. */
export function useBrowseParams(): BrowseParams {
  const { source } = useParams();
  const [params] = useSearchParams();
  const fromPath = isSourceId(source) ? source : null;

  // A Source on screen is the one `/` and the tabs come back to; a page without one keeps what was remembered.
  useEffect(() => {
    if (fromPath && lastSource.read() !== fromPath) {
      lastSource.write(fromPath);
    }
  }, [fromPath]);

  return {
    source: fromPath ?? lastSource.read() ?? DEFAULT_SOURCE,
    q: params.get("q") ?? "",
    raw: params.get("raw") === "1",
  };
}
