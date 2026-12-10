import { describe, expect, it } from "vitest";

import { interleave } from "./interleave";

describe("interleave", () => {
  it("takes from each list in turn and keeps what the longer one has left", () => {
    expect(interleave([["a1", "a2", "a3"], ["b1"]])).toEqual(["a1", "b1", "a2", "a3"]);
  });

  it("is empty for no lists", () => {
    expect(interleave([])).toEqual([]);
  });
});
