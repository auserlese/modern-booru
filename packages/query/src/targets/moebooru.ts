import type { QueryCapabilities } from "../capabilities";

/**
 * Moebooru (yande.re, Konachan), from the sites' search cheat sheets: AND, `-`, `~` (which "does not work well
 * with other tags", so OR is decided here), `tag*` wildcards, `rating:safe|questionable|explicit`,
 * `id:`, `score:`, `width:`, `height:` with `>`, `>=`, `<`, `<=` and `a..b`, and `order:` over id, id_desc,
 * score and score_asc. Repeating a metatag "will not work", which `compile` prevents for ratings and orders.
 * The help pages state no tag limit. 6 is assumed (Moebooru's default configuration), minus a slot for Safe
 * mode's `rating:safe` and one for `order:`, so a limit that is really lower only moves terms to local filtering.
 * There is no general rating on Moebooru, and no favorites count in a post, so `favs:` is decided here and,
 * with no count to read, matches nothing.
 */
export const moebooruQuery: QueryCapabilities = {
  tagLimit: 4,
  overLimit: "local",
  freeMetatags: [],
  metatags: { score: "score", width: "width", height: "height", id: "id" },
  orders: {
    id: { asc: "id", desc: "id_desc" },
    score: { desc: "score", asc: "score_asc" },
  },
  or: false,
  wildcards: true,
  rating: { values: { g: "safe", q: "questionable", e: "explicit" }, list: false },
};
