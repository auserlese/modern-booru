import { describe, expect, it } from "vitest";

import { ApiError } from "./errors";
import { getQueryClient } from "./query-client";

const retries = (error: Error) => {
  const retry = getQueryClient().getDefaultOptions().queries?.retry;

  return typeof retry === "function" ? retry(0, error) : retry;
};

describe("query retry", () => {
  it("asks once more after a 5xx or a lost connection", () => {
    expect(retries(new ApiError(502, "Bad Gateway", { code: "upstream_unavailable", message: "Down." }))).toBe(true);
    expect(retries(new TypeError("fetch failed"))).toBe(true);
  });

  it("does not ask again after a typed 4xx or a Source that took too long", () => {
    expect(retries(new ApiError(429, "Too Many Requests", { code: "upstream_rate_limited", message: "Slow down." }))).toBe(false);
    expect(retries(new ApiError(504, "Gateway Timeout", { code: "upstream_timeout", message: "Too slow." }))).toBe(false);
  });
});
