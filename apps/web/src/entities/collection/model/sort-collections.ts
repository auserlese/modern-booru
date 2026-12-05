import type { Collection } from "~/shared/api";

export type CollectionSort = "recent" | "name" | "size";

const byName = (a: Collection, b: Collection) => a.name.localeCompare(b.name);
const stamp = (collection: Collection) =>
  Date.parse(collection.lastAddedAt ?? collection.createdAt);

const ORDERS: Record<CollectionSort, (a: Collection, b: Collection) => number> = {
  recent: (a, b) => stamp(b) - stamp(a) || byName(a, b),
  name: byName,
  size: (a, b) => b.itemCount - a.itemCount || byName(a, b),
};

/** Favorites is always first; the rest follow the chosen order. Empty ones sink under "recent", where they have no date. */
export function sortCollections(
  collections: readonly Collection[],
  sort: CollectionSort
): Collection[] {
  const order = ORDERS[sort];

  return collections.toSorted((a, b) =>
    a.kind === b.kind ? order(a, b) : a.kind === "favorites" ? -1 : 1
  );
}
