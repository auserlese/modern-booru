import { jsonForScript } from "~/shared/lib/seo";

/** The path nginx (and the dev server) forward to PostHog, so the browser only ever talks to this origin. */
export const INGEST_PATH = "/ingest";

export type AnalyticsConfig = { token: string; uiHost: string };

/** What the page needs to start PostHog, or null while the server has no token and host. */
export function analyticsConfig(posthog: { token: string; host: string } | null): AnalyticsConfig | null {
  if (!posthog) {
    return null;
  }

  return { token: posthog.token, uiHost: posthog.host.replace(".i.posthog.com", ".posthog.com") };
}

/**
 * An inline script that defines a queueing `window.posthog` at once, so nothing captured early is lost, and loads
 * the SDK once the page has loaded and the browser is idle. It does not wait for the app to hydrate, which only
 * happens on the first interaction, so a visitor who leaves without touching the page is still counted.
 */
export function analyticsBootstrapScript({ token, uiHost }: AnalyticsConfig): string {
  const options = {
    api_host: INGEST_PATH,
    ui_host: uiHost,
    defaults: "2026-08-30",
    capture_exceptions: true,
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
  };

  return `(function(w,d,t,o){var p=w.posthog=w.posthog||[];if(p.__SV)return;p.__SV=1;p._i=[];p.people=p.people||[];["capture","identify","reset","captureException","register"].forEach(function(n){p[n]=function(){p.push([n].concat([].slice.call(arguments)))}});function load(){o.tracing_headers=[w.location.hostname];var s=d.createElement("script");s.async=true;s.crossOrigin="anonymous";s.src=o.api_host+"/static/array.js";d.head.appendChild(s);p._i.push([t,o,undefined])}function schedule(){if("requestIdleCallback"in w)w.requestIdleCallback(load,{timeout:4000});else w.setTimeout(load,2000)}if(d.readyState==="complete")schedule();else w.addEventListener("load",schedule,{once:true})})(window,document,${jsonForScript(token)},${jsonForScript(options)})`;
}
