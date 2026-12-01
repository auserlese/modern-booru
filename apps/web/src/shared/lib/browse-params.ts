import { useEffect } from "react";
import { useParams, useSearchParams } from "react-router";

import { lastSource } from "~/shared/storage";

import { rememberSourceCookie } from "./source-cookie";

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
      rememberSourceCookie(fromPath);
    }
  }, [fromPath]);

  return {
    source: fromPath ?? lastSource.read() ?? DEFAULT_SOURCE,
    q: params.get("q") ?? "",
    raw: params.get("raw") === "1",
  };
}

/** The same search as `useBrowseParams`, read from an address, for the server loaders that run before any hook. */
export function browseParamsFromUrl(url: string, source: string | undefined): BrowseParams | null {
  if (!isSourceId(source)) {
    return null;
  }

  const { searchParams } = new URL(url);

  return { source, q: searchParams.get("q") ?? "", raw: searchParams.get("raw") === "1" };
}
