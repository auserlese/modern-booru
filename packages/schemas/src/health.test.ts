import { describe, expect, it } from "vitest";

import { healthResponseSchema } from "./health";

describe("healthResponseSchema", () => {
  it("accepts a well-formed response", () => {
    const parsed = healthResponseSchema.parse({
      status: "ok",
      services: { postgres: "up", redis: "up" },
      time: "2026-01-01T00:00:00.000Z",
    });

    expect(parsed.status).toBe("ok");
  });

  it("rejects an unknown status", () => {
    const result = healthResponseSchema.safeParse({
      status: "fine",
      services: { postgres: "up", redis: "up" },
      time: "2026-01-01T00:00:00.000Z",
    });

    expect(result.success).toBe(false);
  });
});
