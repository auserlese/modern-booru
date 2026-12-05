import { useCallback } from "react";

import { withAnalytics } from "./client";
import type { AnalyticsEventName, AnalyticsEvents } from "./events";

/** Sends `event` with its typed properties. Does nothing while PostHog is not configured. */
export type Capture = <Name extends AnalyticsEventName>(
  name: Name,
  ...properties: AnalyticsEvents[Name] extends undefined ? [] : [AnalyticsEvents[Name]]
) => void;

/** The one way the app sends a product event, so names and properties stay inside `AnalyticsEvents`. */
export function useCapture(): Capture {
  return useCallback<Capture>(
    (name, ...properties) => {
      withAnalytics((posthog) => {
        posthog.capture(name, properties[0]);
      });
    },
    []
  );
}
