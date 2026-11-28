import { describe, expect, it } from "vitest";

import { capabilitiesFor } from "./capabilities";
import { danbooruQuery } from "./targets/danbooru";
import { gelbooruQuery } from "./targets/gelbooru";

describe("capabilitiesFor", () => {
  it("lifts Gelbooru's tag limit for a reader with a Credential, and only for them", () => {
    expect(capabilitiesFor(gelbooruQuery, false).tagLimit).toBe(4);
    expect(capabilitiesFor(gelbooruQuery, true).tagLimit).toBeNull();
  });

  it("leaves a Source that says nothing about it alone", () => {
    expect(capabilitiesFor(danbooruQuery, true)).toBe(danbooruQuery);
  });
});
