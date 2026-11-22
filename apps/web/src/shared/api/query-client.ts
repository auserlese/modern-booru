import { QueryClient } from "@tanstack/react-query";

const MINUTE = 60 * 1000;

/** The app is a client-only SPA (`ssr: false`), so one module-level instance is safe to share. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: MINUTE,
      gcTime: 10 * MINUTE,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
