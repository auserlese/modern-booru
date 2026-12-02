import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { isRouteErrorResponse, type ClientOnErrorFunction } from "react-router";
import { HydratedRouter } from "react-router/dom";
import { PostHogProvider } from "@posthog/react";
import posthog from "posthog-js";

import { env } from "~/shared/config/env";

const posthogEnabled =
  env.PUBLIC_POSTHOG_PROJECT_TOKEN !== undefined && env.PUBLIC_POSTHOG_HOST !== undefined;

if (env.PUBLIC_POSTHOG_PROJECT_TOKEN && env.PUBLIC_POSTHOG_HOST) {
  posthog.init(env.PUBLIC_POSTHOG_PROJECT_TOKEN, {
    api_host: env.PUBLIC_POSTHOG_HOST,
    defaults: "2026-08-30",
    capture_exceptions: true,
    tracing_headers: [window.location.hostname],
  });
}

// React Router catches route, loader, action, and fetcher errors before browser-level
// exception autocapture can observe them. Purposeful route responses and the sanitized
// browser copy of a server error are intentionally excluded.
const onError: ClientOnErrorFunction = (error) => {
  if (!posthogEnabled || isRouteErrorResponse(error)) {
    return;
  }

  if (error instanceof Error && error.message === "Unexpected Server Error") {
    return;
  }

  posthog.captureException(error);
};

const app = (
  <StrictMode>
    <HydratedRouter onError={onError} />
  </StrictMode>
);

startTransition(() => {
  hydrateRoot(
    document,
    posthogEnabled ? <PostHogProvider client={posthog}>{app}</PostHogProvider> : app
  );
});
