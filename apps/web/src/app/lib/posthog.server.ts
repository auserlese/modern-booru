import { createReactRouterErrorHandler, PostHog } from "posthog-node";

import { isScannerNoise } from "./posthog-noise.server";
import { posthogConfig } from "./posthog-config.server";

// One server client captures unhandled runtime exceptions and lets React Router attach
// request identity, session, and page URL to its global error handler.
export const posthog = posthogConfig
  ? new PostHog(posthogConfig.token, {
      host: posthogConfig.host,
      enableExceptionAutocapture: true,
      readPostHogCookie: true,
      // The same filter for the errors the process catches by itself, which never pass through `handleError`.
      beforeSend: (event) => {
        const list: unknown = event.properties?.$exception_list;
        const first: unknown = Array.isArray(list) ? list[0] : undefined;
        const value =
          typeof first === "object" && first !== null && "value" in first ? first.value : undefined;

        return event.event === "$exception" && isScannerNoise(value) ? null : event;
      },
    })
  : null;

export const handleError = posthog
  ? createReactRouterErrorHandler(posthog, { shouldCapture: (error) => !isScannerNoise(error) })
  : undefined;
