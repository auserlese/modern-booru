import { dehydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query";

import { getQueryClient } from "./query-client";

/** What a server loader hands the page: the answers it fetched, ready for the browser to start with. */
export type Prefetched = { dehydrated: DehydratedState };

/**
 * Runs the prefetches of one request in a cache of its own and returns what they stored. A call that fails stores
 * nothing, so the browser asks again and shows the real error there; the page is never lost to a slow Source.
 */
export async function prefetch(run: (client: QueryClient) => Promise<unknown>): Promise<Prefetched> {
  const client = getQueryClient();

  try {
    await run(client);
  } catch {
    // Left to the browser, which retries with its own error handling.
  }

  return { dehydrated: dehydrate(client) };
}

/** Joins the dehydrated caches of every matched route into one, so a single boundary can hydrate them all. */
export function mergeDehydrated(states: readonly (DehydratedState | undefined)[]): DehydratedState {
  const present = states.filter((state): state is DehydratedState => state !== undefined);

  return {
    mutations: present.flatMap((state) => state.mutations),
    queries: present.flatMap((state) => state.queries),
  };
}

function isDehydrated(value: unknown): value is DehydratedState {
  return (
    typeof value === "object" &&
    value !== null &&
    "queries" in value &&
    Array.isArray(value.queries) &&
    "mutations" in value &&
    Array.isArray(value.mutations)
  );
}

/** The cache a route's loader prefetched, or undefined for a loader that returned something else (or nothing). */
export function dehydratedOf(loaderData: unknown): DehydratedState | undefined {
  if (typeof loaderData !== "object" || loaderData === null || !("dehydrated" in loaderData)) {
    return undefined;
  }

  return isDehydrated(loaderData.dehydrated) ? loaderData.dehydrated : undefined;
}
