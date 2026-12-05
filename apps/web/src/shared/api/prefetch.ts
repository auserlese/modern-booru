import type { LoaderFunctionArgs } from "react-router";
import { dehydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query";

import { getQueryClient } from "./query-client";

/** What a server loader hands the page: the answers it fetched, ready for the browser to start with. */
export type Prefetched = { dehydrated: DehydratedState };

/**
 * Runs the prefetches of one request in a cache of its own and returns what they stored. A call that fails stores
 * nothing, so the browser asks again and shows the real error there; the page is never lost to a slow Source.
 */
export async function prefetch(
  run: (client: QueryClient) => Promise<unknown>
): Promise<Prefetched> {
  const client = getQueryClient();

  try {
    await run(client);
  } catch {
    // Left to the browser, which retries with its own error handling.
  }

  return { dehydrated: dehydrate(client) };
}

type RouteArgs = Pick<LoaderFunctionArgs, "params" | "request">;

/**
 * One description of what a route's page reads, as the two loaders a route can export. The server `loader` answers a
 * first load with it. The `clientLoader` only starts the same requests in the browser's cache and returns at once, so
 * moving to the page never waits on them and a prediction can start them early (`shared/lib/route-prefetch`).
 */
export function routePrefetch(preload: (client: QueryClient, args: RouteArgs) => Promise<unknown>) {
  return {
    loader: (args: RouteArgs) => prefetch((client) => preload(client, args)),
    clientLoader: (args: RouteArgs): null => {
      void (async () => {
        try {
          await preload(getQueryClient(), args);
        } catch {
          // Left to the page, which retries with its own error handling.
        }
      })();

      return null;
    },
  };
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
