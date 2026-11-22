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

  it("names the variable that is wrong", () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: "" })).toThrow(/VITE_API_BASE_URL/);
  });
});
