import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { analyticsBootstrapScript, analyticsConfig } from "./bootstrap";

/** Runs the script in a page-like sandbox, then `after`, and returns what `after` evaluates to as JSON. */
function inPage(script: string, after: string): string {
  const loaded: string[] = [];
  const sandbox = {
    loaded,
    location: { hostname: "booru.test" },
    requestIdleCallback: (callback: () => void) => callback(),
    document: {
      readyState: "complete",
      createElement: () => ({ src: "" }),
      head: { appendChild: (element: { src: string }) => loaded.push(element.src) },
    },
  };

  return String(runInNewContext(`window = globalThis; ${script}; ${after}`, sandbox));
}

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

  it("keeps a token with markup from closing the script", () => {
    expect(analyticsBootstrapScript({ token: "</script>", uiHost: "x" })).not.toContain("</script>");
  });
});
