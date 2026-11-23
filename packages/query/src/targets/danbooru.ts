import type { QueryCapabilities } from "../capabilities";

/**
 * Danbooru, anonymous. Checked against the live site: `scenery moss score:>5` is accepted but `scenery moss -sky`
 * is refused, so `score`, `rating`, `filetype` and `order` are free and an excluded tag counts. The other numeric
 * metatags are assumed to count, which is the safe side: it can only move terms to local filtering.
 * If Danbooru changes any of this, this table is the only place to follow.
 */
export const danbooruQuery: QueryCapabilities = {
  tagLimit: 2,
  freeMetatags: ["rating", "type", "score"],
  metatags: {
    score: "score",
    favs: "favcount",
    comments: "comment_count",
    width: "width",
    height: "height",
    id: "id",
    pool: "pool",
    rating: "rating",
    type: "filetype",
  },
  orders: {
    id: { asc: "id", desc: "id_desc" },
    score: { desc: "score", asc: "score_asc" },
    favs: { desc: "favcount", asc: "favcount_asc" },
    comments: { desc: "comment", asc: "comment_asc" },
    random: { desc: "random" },
  },
  or: true,
  wildcards: true,
};
