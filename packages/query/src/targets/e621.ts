import type { QueryCapabilities } from "../capabilities";

/**
 * e621, from its search syntax page (e621.wiki/searching): 40 tags per search with metatags counted, `~` and `-`
 * (also on groups), `*` wildcards (a `~` wildcard is taken literally, so it is decided here), ratings `s q e`,
 * `score:`, `id:`, `favcount:`, `width:`, `height:` with ranges, `filetype:`, `pool:`, and
 * `order:` over id, score, favcount, comment_count with `_asc` to reverse and `random`.
 * The limit is 40 minus one slot for Safe mode's `rating:s` and one for `order:`, which `compile` does not count.
 * e621 has no general rating: a rating `g` is decided here and matches nothing.
 */
export const e621Query: QueryCapabilities = {
  tagLimit: 38,
  overLimit: "source",
  freeMetatags: [],
  metatags: {
    score: "score",
    favs: "favcount",
    width: "width",
    height: "height",
    id: "id",
    pool: "pool",
    type: "filetype",
  },
  orders: {
    id: { asc: "id", desc: "id_desc" },
    score: { desc: "score", asc: "score_asc" },
    favs: { desc: "favcount", asc: "favcount_asc" },
    comments: { desc: "comment_count", asc: "comment_count_asc" },
    random: { desc: "random" },
  },
  or: true,
  orWildcards: false,
  wildcards: true,
  rating: { values: { g: "s", q: "q", e: "e" }, list: false },
};
