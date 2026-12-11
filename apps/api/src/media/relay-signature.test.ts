import { describe, expect, it } from "vitest";

import { decodeTarget, encodeTarget, relayPath, signRelay, verifyRelay } from "./relay-signature";

const secret = "test-secret-0123456789-0123456789";
const url = "https://img3.gelbooru.com/images/ab/cd/x.jpg?token=1&a=b";

describe("relay signatures", () => {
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
    expect(verifyRelay(secret, "gelbooru", url, signRelay(secret, "gelbooru", url))).toBe(true);
  });

  it("refuses a tampered URL, another host, another Source, another secret or a bad signature", () => {
    const sig = signRelay(secret, "gelbooru", url);

    expect(verifyRelay(secret, "gelbooru", `${url}x`, sig)).toBe(false);
    expect(verifyRelay(secret, "gelbooru", url.replace("gelbooru.com", "evil.example"), sig)).toBe(false);
    expect(verifyRelay(secret, "safebooru", url, sig)).toBe(false);
    expect(verifyRelay("another-secret-0123456789-012345", "gelbooru", url, sig)).toBe(false);
    expect(verifyRelay(secret, "gelbooru", url, sig.slice(1))).toBe(false);
    expect(verifyRelay(secret, "gelbooru", url, "")).toBe(false);
  });

  it("builds a <source>/<signature>/<target> path with no slash inside a segment", () => {
    const path = relayPath(secret, "gelbooru", url);

    expect(path).toBe(`gelbooru/${signRelay(secret, "gelbooru", url)}/${encodeTarget(url)}`);
    expect(path.split("/")).toHaveLength(3);
  });
});
