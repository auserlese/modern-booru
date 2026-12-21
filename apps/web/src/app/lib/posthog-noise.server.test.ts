import { describe, expect, it } from "vitest";

import { isScannerNoise } from "./posthog-noise.server";

describe("isScannerNoise", () => {
  it("drops the origin mismatch a scanner's form post causes", () => {
    expect(isScannerNoise(new Error("request.url origin does not match origin header"))).toBe(true);
    expect(isScannerNoise("request.url origin does not match origin header")).toBe(true);
  });

  it("keeps every other error", () => {
    expect(isScannerNoise(new Error("The Source took too long"))).toBe(false);
    expect(isScannerNoise(undefined)).toBe(false);
  });
});
