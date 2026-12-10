import { useSyncExternalStore } from "react";

import { sessionReplay } from "~/shared/storage";

import { withAnalytics } from "./client";

/** Remembers the choice in this browser and applies it now. Sampling still decides whether a started recording happens. */
export function setSessionReplayAllowed(allowed: boolean) {
  sessionReplay.write(allowed);
  withAnalytics((posthog) => {
    if (allowed) {
      posthog.startSessionRecording();
    } else {
      posthog.stopSessionRecording();
    }
  });
}

/** Whether this browser allows session replays, and the switch for it. */
export function useSessionReplay(): [boolean, (allowed: boolean) => void] {
  const allowed = useSyncExternalStore(sessionReplay.subscribe, sessionReplay.read, () => true);

  return [allowed, setSessionReplayAllowed];
}
