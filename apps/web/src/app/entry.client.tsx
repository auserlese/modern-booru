import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { isRouteErrorResponse, type ClientOnErrorFunction } from "react-router";
import { HydratedRouter } from "react-router/dom";

import { withAnalytics } from "~/shared/analytics";
import { installTranslateGuard } from "~/shared/lib/translate-guard";

// Before React touches the DOM: page translation swaps text nodes under it (see translate-guard.ts).
installTranslateGuard();

// React Router catches route, loader, action, and fetcher errors before browser-level
// exception autocapture can observe them. Purposeful route responses and the sanitized
// browser copy of a server error are intentionally excluded.
const onError: ClientOnErrorFunction = (error) => {
  if (isRouteErrorResponse(error)) {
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
