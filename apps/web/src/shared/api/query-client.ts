import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "./errors";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
        gcTime: inMilliseconds(10, TIME_UNIT.MINUTE),
        // A typed 4xx (rate limited, bad query, not found) will not change on a retry. A Source that just used the whole
        // timeout is not asked again at once: the reader would wait twice as long for the same error.
        retry: (failureCount, error) =>
          failureCount < 1 &&
          !(error instanceof ApiError && (error.status < 500 || error.code === "upstream_timeout")),
        refetchOnWindowFocus: false,
      },
    },
  });
}

/** The browser keeps one client for the life of the tab. */
export const queryClient = createQueryClient();

/** The server must never share a cache between visitors: each request gets its own. */
export const getQueryClient = () => (import.meta.env.SSR ? createQueryClient() : queryClient);
