import { describe, expect, it } from "vitest";

import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("defaults the API base URL to the dev proxy", () => {
    expect(parseEnv({}).API_BASE_URL).toBe("/api");
  });

  it("reads only VITE_ variables", () => {
    expect(parseEnv({ VITE_API_BASE_URL: "https://api.test", API_BASE_URL: "ignored" })).toEqual({
      API_BASE_URL: "https://api.test",
    });
  });

  it("treats blank PostHog variables as unset", () => {
    const env = parseEnv({
      VITE_PUBLIC_POSTHOG_PROJECT_TOKEN: "  ",
      VITE_PUBLIC_POSTHOG_HOST: " https://eu.i.posthog.com ",
    });

    expect(env.PUBLIC_POSTHOG_PROJECT_TOKEN).toBeUndefined();
    expect(env.PUBLIC_POSTHOG_HOST).toBe("https://eu.i.posthog.com");
  });

  it("names the variable that is wrong", () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: "" })).toThrow(/VITE_API_BASE_URL/);
  });
});
