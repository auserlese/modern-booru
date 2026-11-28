import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "./errors";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";


/** The app is a client-only SPA (`ssr: false`), so one module-level instance is safe to share. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
      gcTime: inMilliseconds(10, TIME_UNIT.MINUTE),
      // A typed 4xx (rate limited, bad query, not found) will not change on a retry.
      retry: (failureCount, error) =>
        failureCount < 1 && !(error instanceof ApiError && error.status < 500),
      refetchOnWindowFocus: false,
    },
  },
});
