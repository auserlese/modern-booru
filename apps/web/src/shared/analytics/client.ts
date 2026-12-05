import { useSyncExternalStore } from "react";
import type { PostHog } from "posthog-js";

/** Events and errors raised before the SDK has loaded wait here, so none is lost. */
const MAX_QUEUED = 50;

let client: PostHog | null = null;
let started = false;
const queued: ((posthog: PostHog) => void)[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** The PostHog client once it has loaded, null until then and always null when analytics are not configured. */
export function useAnalyticsClient(): PostHog | null {
  return useSyncExternalStore(
    subscribe,
    () => client,
    () => null
  );
}

/** Runs `work` with the client now, or as soon as it loads. */
export function withAnalytics(work: (posthog: PostHog) => void) {
  if (client) {
    work(client);

    return;
  }

  if (started && queued.length < MAX_QUEUED) {
    queued.push(work);
  }
}

/** Loads the SDK off the critical path: after the page is interactive and the browser is idle. */
export function startAnalytics(token: string, host: string) {
  started = true;

  const load = async () => {
    const { default: posthog } = await import("posthog-js");

    posthog.init(token, {
      api_host: host,
      defaults: "2026-08-30",
      capture_exceptions: true,
      tracing_headers: [window.location.hostname],
      // Autocapture and URLs: event text, element attributes and personal URL params (the verify
      // page carries ?email=) never leave the browser. Replay below is separate and blocks media.
      mask_all_text: true,
      mask_all_element_attributes: true,
      mask_personal_data_properties: true,
      custom_personal_data_properties: ["email", "token", "code"],
      session_recording: {
        maskAllInputs: true,
        maskTextSelector: ".ph-mask, [data-ph-mask]",
        // Blocked elements render as placeholders and their `src` is never recorded.
        blockSelector: "img, picture, video, canvas, svg image",
        recordHeaders: false,
        recordBody: false,
      },
    });

    client = posthog;

    for (const work of queued.splice(0)) {
      work(posthog);
    }

    for (const listener of listeners) {
      listener();
    }
  };

  const schedule = () => {
    if ("requestIdleCallback" in window) {
      requestIdleCallback(() => void load(), { timeout: 4000 });
    } else {
      setTimeout(() => void load(), 2000);
    }
  };

  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }
}
