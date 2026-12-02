import { env } from "~/shared/config/env";

export type PostHogConfig = { token: string; host: string };

const blankToUndefined = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

// The build inlines VITE_ variables, but the server container is configured when it starts, so the process
// environment fills whatever the build left out.
const token =
  env.PUBLIC_POSTHOG_PROJECT_TOKEN ??
  blankToUndefined(process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN);
const host = env.PUBLIC_POSTHOG_HOST ?? blankToUndefined(process.env.VITE_PUBLIC_POSTHOG_HOST);

/** Null when PostHog is not configured, which turns every server-side capture off. */
export const posthogConfig: PostHogConfig | null = token && host ? { token, host } : null;
