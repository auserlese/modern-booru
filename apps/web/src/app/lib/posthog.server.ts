import { createReactRouterErrorHandler, PostHog } from "posthog-node";

import { posthogConfig } from "./posthog-config.server";

// One server client captures unhandled runtime exceptions and lets React Router attach
// request identity, session, and page URL to its global error handler.
export const posthog = posthogConfig
  ? new PostHog(posthogConfig.token, {
      host: posthogConfig.host,
      enableExceptionAutocapture: true,
      readPostHogCookie: true,
    })
  : null;

export const handleError = posthog ? createReactRouterErrorHandler(posthog) : undefined;
