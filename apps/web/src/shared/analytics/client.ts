import type { PostHog } from "posthog-js";

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface Window {
    /** A queueing stub from the page's first script, then the SDK itself once it has loaded. Absent when analytics are not configured. */
    posthog?: PostHog;
  }
}

/** Runs `work` with PostHog. Before the SDK loads the stub queues the call, so nothing is lost; without a configuration it does nothing. */
export function withAnalytics(work: (posthog: PostHog) => void) {
  const posthog = typeof window === "undefined" ? undefined : window.posthog;

  if (posthog) {
    work(posthog);
  }
}
