import { describe, expect, it } from "vitest";

import { requestIdOf } from "./request-id";

describe("requestIdOf", () => {
  it("keeps a well formed id from the caller", () => {
    expect(requestIdOf({ headers: { "x-request-id": "trace-abc.123" } })).toBe("trace-abc.123");
  });

  it.each(["", "has space", "line\nbreak", "x".repeat(129), "quote\"d"])("replaces %j", (sent) => {
    expect(requestIdOf({ headers: { "x-request-id": sent } })).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("answers the same id every time for one request", () => {
    const request = { headers: {} };

    expect(requestIdOf(request)).toBe(requestIdOf(request));
  });
});
