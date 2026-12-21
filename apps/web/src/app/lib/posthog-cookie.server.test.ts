import { describe, expect, it } from "vitest";

import { readPostHogIdentity } from "./posthog-cookie.server";

const NOW = 1_700_000_000_000;
const cookieOf = (value: unknown) =>
  `ph_phc_x_posthog=${encodeURIComponent(JSON.stringify(value))}`;

describe("readPostHogIdentity", () => {
  it("reads the distinct id and a live session", () => {
    const header = `theme=dark; ${cookieOf({ distinct_id: "d1", $sesid: [NOW - 60_000, "s1", NOW - 600_000] })}`;

    expect(readPostHogIdentity(header, "phc_x", NOW)).toEqual({
      distinctId: "d1",
      sessionId: "s1",
    });
  });

  it("drops a session idle past the SDK's limit but keeps the browser", () => {
    const header = cookieOf({
      distinct_id: "d1",
      $sesid: [NOW - 31 * 60_000, "s1", NOW - 3_600_000],
    });

    expect(readPostHogIdentity(header, "phc_x", NOW)).toEqual({
      distinctId: "d1",
      sessionId: null,
    });
  });

  it("is null before the SDK has run, for another project's cookie and for a damaged one", () => {
    expect(readPostHogIdentity(null, "phc_x", NOW)).toBeNull();
    expect(readPostHogIdentity("theme=dark", "phc_x", NOW)).toBeNull();
    expect(readPostHogIdentity(cookieOf({ distinct_id: "d1" }), "phc_y", NOW)).toBeNull();
    expect(readPostHogIdentity("ph_phc_x_posthog=%7Bnot-json", "phc_x", NOW)).toBeNull();
    expect(readPostHogIdentity(cookieOf({ nothing: true }), "phc_x", NOW)).toBeNull();
  });
});
