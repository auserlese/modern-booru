import { describe, expect, it } from "vitest";

import { signImagorPath, SpriteUrlSigner } from "./sprite-url";

const secret = "test-secret-0123456789";

describe("signImagorPath", () => {
  it("matches what scripts/imagor-sign.mjs prints for the same path and secret", () => {
    // Vector produced by `signImagorPath` in scripts/imagor-sign.mjs, the helper imagor was verified with.
    expect(signImagorPath("fit-in/10x10/https://cdn.donmai.us/x.jpg", secret)).toBe(
      "5QcYPT_VjAuTrPdS598GBPNkca1RKdFmV8wQVc3rDyE=/fit-in/10x10/https://cdn.donmai.us/x.jpg"
    );
  });
});

describe("SpriteUrlSigner", () => {
  it("signs a stored key as WebP under the public base, at the size it is given", () => {
    const sprite = new SpriteUrlSigner({ secret, publicBaseUrl: "/img/" }).stored("sb/danbooru/1.jpg", 640, 90);

    expect(sprite).toEqual({
      url: `/img/${signImagorPath("filters:format(webp):quality(80)/sb/danbooru/1.jpg", secret)}`,
      width: 640,
      height: 90,
    });
  });
});
