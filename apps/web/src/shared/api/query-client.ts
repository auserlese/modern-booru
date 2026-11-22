import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "./errors";

const MINUTE = 60 * 1000;

/** The app is a client-only SPA (`ssr: false`), so one module-level instance is safe to share. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: MINUTE,
      gcTime: 10 * MINUTE,
      // A typed 4xx (rate limited, bad query, not found) will not change on a retry.
      retry: (failureCount, error) =>
        failureCount < 1 && !(error instanceof ApiError && error.status < 500),
      refetchOnWindowFocus: false,
    },
  },
});
