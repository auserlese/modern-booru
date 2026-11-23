import { describe, expect, it } from "vitest";

import {
  decodeTarget,
  encodeTarget,
  originPath,
  signOrigin,
  verifyOrigin,
} from "./origin-signature";

const secret = "test-secret-0123456789";
const url = "https://cdn.donmai.us/original/ab/cd/x.jpg?token=1&a=b";

describe("origin signatures", () => {
  it("round-trips a URL through one path segment with no query characters", () => {
    const target = encodeTarget(url);

    expect(target).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeTarget(target)).toBe(url);
  });

  it("rejects a target with characters outside base64url", () => {
    expect(decodeTarget("a/b")).toBeNull();
    expect(decodeTarget("a?b")).toBeNull();
  });

  it("verifies its own signature", () => {
    expect(verifyOrigin(secret, "danbooru", url, signOrigin(secret, "danbooru", url))).toBe(true);
  });

  it("refuses another URL, another secret, a truncated or an empty signature", () => {
    const sig = signOrigin(secret, "danbooru", url);

    expect(verifyOrigin(secret, "danbooru", `${url}x`, sig)).toBe(false);
    expect(verifyOrigin("another-secret-0123456789", "danbooru", url, sig)).toBe(false);
    expect(verifyOrigin(secret, "danbooru", url, sig.slice(1))).toBe(false);
    expect(verifyOrigin(secret, "danbooru", url, "")).toBe(false);
  });

  it("builds the <source>/<signature>/<target> path", () => {
    expect(originPath(secret, "danbooru", url)).toBe(
      `danbooru/${signOrigin(secret, "danbooru", url)}/${encodeTarget(url)}`
    );
  });
});
