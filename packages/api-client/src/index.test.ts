import { healthResponseSchema } from "@unibooru/schemas";
import { describe, expect, it } from "vitest";

import { zGetHealthResponse } from "./index";

describe("generated client", () => {
  it("accepts what the shared schema produces for /health", () => {
    const sample = healthResponseSchema.parse({
      status: "degraded",
      services: { postgres: "up", redis: "down" },
      time: new Date().toISOString(),
    });

    expect(zGetHealthResponse.parse(sample)).toEqual(sample);
  });
});
