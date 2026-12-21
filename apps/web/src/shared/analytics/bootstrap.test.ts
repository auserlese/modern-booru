import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { SESSION_REPLAY_KEY } from "~/shared/storage";

import { analyticsBootstrapScript, analyticsConfig } from "./bootstrap";

/** Runs the script in a page-like sandbox with the given `localStorage`, then `after`, and returns what `after` evaluates to as text. */
function inPage(
  script: string,
  after: string,
  stored: Record<string, string> = {},
  location = { hostname: "booru.test", href: "https://booru.test/danbooru", pathname: "/danbooru" }
): string {
  const loaded: string[] = [];
  const sandbox = {
    loaded,
    location,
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

/** The calls the stub queued, from the page's `JSON.stringify(posthog)`. */
function queueOf(json: string): unknown[][] {
  const parsed: unknown = JSON.parse(json);
  const queue: unknown[] = Array.isArray(parsed) ? parsed : [];

  return queue.map((call): unknown[] => (Array.isArray(call) ? call : []));
}

/** The `timestamp` option of a queued capture, as the JSON the stub's `Date` became. */
function timestampOf(call: unknown[] | undefined): string {
  const options = call?.[3];

  return typeof options === "object" && options !== null && "timestamp" in options
    ? String(options.timestamp)
    : "";
}

/** What the stub queued after the landing page's own `$pageview`, once `work` has run in a post page. */
function queuedAfter(work: string): unknown[][] {
  const landing = {
    hostname: "booru.test",
    href: "https://booru.test/e621/posts/7",
    pathname: "/e621/posts/7",
  };

  return queueOf(inPage(script, `${work}; JSON.stringify(posthog)`, {}, landing)).slice(1);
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
    expect(
      inPage(script, `posthog.register({ app_locale: "en" }); JSON.stringify(posthog.slice(1))`)
    ).toBe('[["register",{"app_locale":"en"}]]');
  });

  describe("queued captures", () => {
    it("keep the address they happened on, not the one the SDK sees when it replays them", () => {
      const [event] = queuedAfter(
        `posthog.capture("post:post_view", { source_id: "e621" }); location.href = "https://booru.test/e621"; location.pathname = "/e621"`
      );

      expect(event?.slice(0, 3)).toEqual([
        "capture",
        "post:post_view",
        {
          $current_url: "https://booru.test/e621/posts/7",
          $pathname: "/e621/posts/7",
          source_id: "e621",
        },
      ]);
    });

    it("keep the time they happened, handed to the SDK as the capture's timestamp option", () => {
      const before = Date.now();
      const [event] = queuedAfter(`posthog.capture("a:b_click")`);
      const stamped = new Date(timestampOf(event)).getTime();

      expect(stamped).toBeGreaterThanOrEqual(before);
      expect(stamped).toBeLessThanOrEqual(Date.now());
    });

    it("let a caller's own properties and timestamp win", () => {
      const [event] = queuedAfter(
        `posthog.capture("a:b_click", { $pathname: "/x" }, { timestamp: new Date(0) })`
      );

      expect(event?.[2]).toEqual({
        $current_url: "https://booru.test/e621/posts/7",
        $pathname: "/x",
      });
      expect(timestampOf(event)).toBe("1970-01-01T00:00:00.000Z");
    });
  });

  it("queues the landing page's $pageview at once, on the address it was served from", () => {
    const [pageview] = queueOf(inPage(script, "JSON.stringify(posthog)"));

    expect(pageview?.slice(0, 3)).toEqual([
      "capture",
      "$pageview",
      { $current_url: "https://booru.test/danbooru", $pathname: "/danbooru" },
    ]);
    expect(timestampOf(pageview)).not.toBe("");
  });

  it("leaves the SDK's own $pageview off, since the stub and the app queue theirs", () => {
    expect(inPage(script, "String(posthog._i[0][1].capture_pageview)")).toBe("false");
    expect(inPage(script, "String(posthog._i[0][1].capture_pageleave)")).toBe("true");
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
    expect(inPage(script, "String(posthog._i[0][1].mask_all_element_attributes)")).toBe(
      "undefined"
    );
    expect(inPage(script, "String(posthog._i[0][1].session_recording.maskTextSelector)")).toBe(
      "undefined"
    );
    expect(inPage(script, "posthog._i[0][1].session_recording.maskAllInputs")).toBe("false");
    expect(inPage(script, "posthog._i[0][1].session_recording.maskInputOptions.password")).toBe(
      "true"
    );
    expect(inPage(script, "posthog._i[0][1].session_recording.maskInputOptions.email")).toBe(
      "true"
    );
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
    expect(analyticsBootstrapScript({ token: "</script>", uiHost: "x" })).not.toContain(
      "</script>"
    );
  });
});
