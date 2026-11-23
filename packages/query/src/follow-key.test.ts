import { describe, expect, it } from "vitest";

import { followKey } from "./follow-key";

describe("followKey", () => {
  it("is the same for reordered, re-cased and duplicated terms", () => {
    expect(followKey("Cat  1girl", false)).toBe(followKey("1girl cat cat", false));
    expect(followKey("Long_Hair", false)).toBe(followKey("long_hair", false));
  });

  it("tells a search from a different one, and raw text from ours", () => {
    expect(followKey("cat", false)).not.toBe(followKey("dog", false));
    expect(followKey("cat -dog", false)).not.toBe(followKey("cat dog", false));
    expect(followKey("cat", true)).not.toBe(followKey("cat", false));
  });

  it("keeps raw text as typed apart from spacing", () => {
    expect(followKey(" Cat   dog ", true)).toBe("raw:Cat dog");
  });
});
