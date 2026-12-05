import {
  type OrderField,
  type OrderTerm,
  type QueryCapabilities,
  addTerm,
  danbooruQuery,
  e621Query,
  gelbooruQuery,
  moebooruQuery,
  parse,
  safebooruQuery,
  serialize,
} from "@unibooru/query";

import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";

export type SortId = "newest" | "score" | "favs" | "id" | "random";

type Sort = {
  id: SortId;
  label: () => string;
  /** The `order:` term that makes it, or null for the Source's own order (newest first). */
  order: Pick<OrderTerm, "field" | "dir"> | null;
};

/** The sorts of the main head, in menu order. Each is one `order:` metatag of the Query, so the URL still says it all. */
export const SORTS: readonly Sort[] = [
  { id: "score", label: m.sort_score, order: { field: "score", dir: "desc" } },
  { id: "favs", label: m.sort_favs, order: { field: "favs", dir: "desc" } },
  { id: "newest", label: m.sort_newest, order: null },
  { id: "id", label: m.sort_id, order: { field: "id", dir: "asc" } },
  { id: "random", label: m.sort_random, order: { field: "random", dir: "desc" } },
];

const CAPS: Record<SourceId, QueryCapabilities> = {
  danbooru: danbooruQuery,
  gelbooru: gelbooruQuery,
  safebooru: safebooruQuery,
  e621: e621Query,
  yandere: moebooruQuery,
  konachan: moebooruQuery,
};

/** Whether the Source can produce this sort. A sort it cannot do is disabled, with the reason, not hidden. */
export function sortSupported(sort: Sort, source: SourceId): boolean {
  return (
    sort.order === null || CAPS[source].orders[sort.order.field]?.[sort.order.dir] !== undefined
  );
}

/** The sort the Query asks for (its last `order:`), or null for an order the menu has no entry for. */
export function sortOf(q: string): SortId | null {
  const last = parse(q).query.terms.findLast((term) => term.kind === "order");

  if (!last) {
    return "newest";
  }

  const field: OrderField = last.field;

  return (
    SORTS.find((sort) => sort.order?.field === field && sort.order.dir === last.dir)?.id ?? null
  );
}

/** The Query text with this sort and no other `order:`. */
export function withSort(q: string, id: SortId): string {
  const { query } = parse(q);
  const sort = SORTS.find((entry) => entry.id === id);
  const bare = { terms: query.terms.filter((term) => term.kind !== "order") };

  return serialize(sort?.order ? addTerm(bare, { kind: "order", ...sort.order }) : bare);
}
