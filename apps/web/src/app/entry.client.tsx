import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { isRouteErrorResponse, type ClientOnErrorFunction } from "react-router";
import { HydratedRouter } from "react-router/dom";

import { startAnalytics, withAnalytics } from "~/shared/analytics";
import { env } from "~/shared/config/env";

const { PUBLIC_POSTHOG_PROJECT_TOKEN: token, PUBLIC_POSTHOG_HOST: host } = env;
const posthogEnabled = token !== undefined && host !== undefined;

// The SDK is large, so it loads after the page is interactive (see `startAnalytics`), never before hydration.
if (token && host) {
  startAnalytics(token, host);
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

  withAnalytics((posthog) => {
    posthog.captureException(error);
  });
};

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter onError={onError} />
    </StrictMode>
  );
});
