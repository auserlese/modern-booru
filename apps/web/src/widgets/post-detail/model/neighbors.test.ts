import { describe, expect, it } from "vitest";

import { neighborsOf } from "./neighbors";

describe("neighborsOf", () => {
  const ids = ["a", "b", "c"];

  it("finds both neighbors in the middle", () => {
    expect(neighborsOf(ids, "b")).toEqual({ previous: "a", next: "c" });
  });

  it("has none past either end", () => {
    expect(neighborsOf(ids, "a")).toEqual({ previous: null, next: "b" });
    expect(neighborsOf(ids, "c")).toEqual({ previous: "b", next: null });
  });

  it("has none for a post that is not in the list", () => {
    expect(neighborsOf(ids, "z")).toEqual({ previous: null, next: null });
    expect(neighborsOf([], "a")).toEqual({ previous: null, next: null });
  });
});
