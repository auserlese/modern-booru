import { describe, expect, it } from "vitest";

import type { Collection } from "~/shared/api";

import { sortCollections } from "./sort-collections";

const make = (name: string, over: Partial<Collection> = {}): Collection => ({
  id: name,
  kind: "user",
  name,
  itemCount: 0,
  covers: [],
  sources: [],
  lastAddedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("sortCollections", () => {
  const favorites = make("Favorites", { kind: "favorites", itemCount: 1 });
  const old = make("Old", { itemCount: 9, lastAddedAt: "2026-02-01T00:00:00.000Z" });
  const fresh = make("Fresh", { itemCount: 3, lastAddedAt: "2026-03-01T00:00:00.000Z" });
  const empty = make("Empty");
  const all = [empty, old, favorites, fresh];

  it("keeps Favorites first whatever the order", () => {
    for (const sort of ["recent", "name", "size"] as const) {
      expect(sortCollections(all, sort)[0]).toBe(favorites);
    }
  });

  it("orders by last addition, name or size", () => {
    expect(sortCollections(all, "recent").map((c) => c.name)).toEqual([
      "Favorites",
      "Fresh",
      "Old",
      "Empty",
    ]);
    expect(sortCollections(all, "name").map((c) => c.name)).toEqual([
      "Favorites",
      "Empty",
      "Fresh",
      "Old",
    ]);
    expect(sortCollections(all, "size").map((c) => c.name)).toEqual([
      "Favorites",
      "Old",
      "Fresh",
      "Empty",
    ]);
  });
});
