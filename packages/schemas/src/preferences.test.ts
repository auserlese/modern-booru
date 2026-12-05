import { describe, expect, it } from "vitest";

import { defaultPreferences, preferencesSchema } from "./preferences";

describe("preferencesSchema", () => {
  it("fills every field from an empty object, with Safe mode on", () => {
    expect(preferencesSchema.parse({})).toEqual(defaultPreferences);
    expect(defaultPreferences.safeMode).toBe(true);
  });

  it("keeps what is set and defaults the rest", () => {
    expect(preferencesSchema.parse({ theme: "mocha", density: 3 })).toMatchObject({
      theme: "mocha",
      density: 3,
      hoverPeek: true,
    });
  });

  it("parses a stored object from before animateGifsOnHover to off", () => {
    expect(preferencesSchema.parse({ theme: "light", hoverPeek: false }).animateGifsOnHover).toBe(
      false
    );
  });

  it("parses a stored object from before autoplayVideos to on, and keeps an explicit off", () => {
    expect(preferencesSchema.parse({ theme: "light" }).autoplayVideos).toBe(true);
    expect(preferencesSchema.parse({ autoplayVideos: false }).autoplayVideos).toBe(false);
  });

  it("rejects a density outside 1 to 10 and an unknown theme", () => {
    expect(preferencesSchema.safeParse({ density: 11 }).success).toBe(false);
    expect(preferencesSchema.safeParse({ density: 0 }).success).toBe(false);
    expect(preferencesSchema.safeParse({ theme: "neon" }).success).toBe(false);
  });
});
