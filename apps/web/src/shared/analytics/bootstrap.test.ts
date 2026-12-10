import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { SESSION_REPLAY_KEY } from "~/shared/storage";

import { analyticsBootstrapScript, analyticsConfig } from "./bootstrap";

/** Runs the script in a page-like sandbox with the given `localStorage`, then `after`, and returns what `after` evaluates to as text. */
function inPage(script: string, after: string, stored: Record<string, string> = {}): string {
  const loaded: string[] = [];
  const sandbox = {
    loaded,
    location: { hostname: "booru.test" },
    localStorage: { getItem: (key: string) => stored[key] ?? null },
    requestIdleCallback: (callback: () => void) => callback(),
    document: {
      readyState: "complete",
      createElement: () => ({ src: "" }),
      head: { appendChild: (element: { src: string }) => loaded.push(element.src) },
    },
  };

  return String(runInNewContext(`window = globalThis; ${script}; ${after}`, sandbox));
}

/** Calls the init options' `loaded` hook with a browser in the given `$user_state`, and counts the resets that also drop the device id. */
const loadedWith = (state: string) =>
  `var resets = 0; posthog._i[0][1].loaded({ get_property: function (key) { return key === "$user_state" ? "${state}" : undefined }, reset: function (deviceToo) { if (deviceToo === true) resets++ } }); resets`;

const script = analyticsBootstrapScript({ token: "phc_x", uiHost: "https://us.posthog.com" });

describe("analyticsConfig", () => {
  it("is null without a token and host", () => {
    expect(analyticsConfig(null)).toBeNull();
  });

  it("points the app link at the region's UI host", () => {
    expect(analyticsConfig({ token: "phc_x", host: "https://eu.i.posthog.com" })).toEqual({
      token: "phc_x",
      uiHost: "https://eu.posthog.com",
    });
  });
});

describe("analyticsBootstrapScript", () => {
  it("queues calls made before the SDK exists", () => {
    expect(inPage(script, `posthog.capture("post_viewed", { id: 1 }); JSON.stringify(posthog)`)).toBe(
      '[["capture","post_viewed",{"id":1}]]'
    );
  });

  it("loads the SDK from the app's own origin", () => {
    expect(inPage(script, "JSON.stringify(loaded)")).toBe('["/ingest/static/array.js"]');
  });

  it("hands the SDK its init call with the proxy as api_host", () => {
    expect(inPage(script, "posthog._i[0][0]")).toBe("phc_x");
    expect(inPage(script, "posthog._i[0][1].api_host")).toBe("/ingest");
    expect(inPage(script, "posthog._i[0][1].ui_host")).toBe("https://us.posthog.com");
    expect(inPage(script, "posthog._i[0][1].tracing_headers[0]")).toBe("booru.test");
  });

  it("never creates person profiles", () => {
    expect(inPage(script, "posthog._i[0][1].person_profiles")).toBe("never");
  });

  it("records text, attributes and inputs, masking only passwords and emails", () => {
    expect(inPage(script, "String(posthog._i[0][1].mask_all_text)")).toBe("undefined");
    expect(inPage(script, "String(posthog._i[0][1].mask_all_element_attributes)")).toBe("undefined");
    expect(inPage(script, "String(posthog._i[0][1].session_recording.maskTextSelector)")).toBe("undefined");
    expect(inPage(script, "posthog._i[0][1].session_recording.maskAllInputs")).toBe("false");
    expect(inPage(script, "posthog._i[0][1].session_recording.maskInputOptions.password")).toBe("true");
    expect(inPage(script, "posthog._i[0][1].session_recording.maskInputOptions.email")).toBe("true");
  });

  it("blocks media unless it is rated general", () => {
    expect(inPage(script, "posthog._i[0][1].session_recording.blockSelector")).toBe(
      '[data-rating]:not([data-rating="g"])'
    );
  });

  it("turns session recording off in a browser that opted out of replays", () => {
    const disabled = "String(posthog._i[0][1].disable_session_recording)";

    expect(inPage(script, disabled, { [SESSION_REPLAY_KEY]: "false" })).toBe("true");
    expect(inPage(script, disabled, { [SESSION_REPLAY_KEY]: "true" })).toBe("undefined");
    expect(inPage(script, disabled)).toBe("undefined");
  });

  it("resets a browser that an earlier version identified", () => {
    expect(inPage(script, loadedWith("identified"))).toBe("1");
    expect(inPage(script, loadedWith("anonymous"))).toBe("0");
  });

  it("keeps a token with markup from closing the script", () => {
    expect(analyticsBootstrapScript({ token: "</script>", uiHost: "x" })).not.toContain("</script>");
  });
});
