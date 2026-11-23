import type { QueryCapabilities } from "../capabilities";

/**
 * Danbooru, anonymous. The limit and which metatags are free come from its help pages and are checked by the
 * contract smoke in the API; if Danbooru changes them, this table is the only place to follow.
 */
export const danbooruQuery: QueryCapabilities = {
  tagLimit: 2,
  freeMetatags: ["rating", "type"],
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
