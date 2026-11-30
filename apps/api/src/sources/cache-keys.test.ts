import { describe, expect, it } from "vitest";

import { tagCacheKeys } from "./cache-keys";

describe("tagCacheKeys", () => {
  it("gives two Accounts with different Credentials one data key", () => {
    const a = tagCacheKeys.autocomplete("danbooru@1a2b", "cred-aaaa", "p1");
    const b = tagCacheKeys.autocomplete("danbooru@1a2b", "cred-bbbb", "p1");

    expect(a.data).toBe(b.data);
    expect(a.data).not.toContain("cred-");
  });

  it("keeps failures apart per scope, and apart from any data key", () => {
    const anon = tagCacheKeys.tag("gelbooru@1", "shared", "scenery");
    const keyed = tagCacheKeys.tag("gelbooru@1", "cred-aaaa", "scenery");

    expect(anon.failure).not.toBe(keyed.failure);
    expect(anon.failure).not.toBe(anon.data);
    expect(tagCacheKeys.tag("gelbooru@1", "x", "shared:scenery").data).not.toBe(anon.failure);
  });

  it("still separates upstreams and tag kinds", () => {
    expect(tagCacheKeys.tag("danbooru@1", "s", "n").data).not.toBe(tagCacheKeys.tag("danbooru@2", "s", "n").data);
    expect(tagCacheKeys.tag("danbooru@1", "s", "n").data).not.toBe(tagCacheKeys.knowledge("danbooru@1", "s", "n").data);
  });
});
