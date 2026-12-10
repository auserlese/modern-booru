import type { QueryCapabilities } from "../capabilities";

/**
 * Danbooru. Checked against the live site: `scenery moss score:>5` is accepted but `scenery moss -sky` is refused,
 * so `score`, `rating`, `filetype` and `order` are free and an excluded tag counts. The other numeric metatags are
 * assumed to count, which only makes the searches we write ourselves (`tagLimit` as their budget) shorter.
 * Danbooru enforces the limit itself, by account level (two tags without Gold, six on Gold) and with free metatags,
 * so every term is sent and its refusal is shown (`overLimit: "source"`). It is never filtered around: Danbooru's
 * terms forbid tools that bypass account limits, and each filtered page cost it several requests.
 * If Danbooru changes any of this, this table is the only place to follow.
 */
export const danbooruQuery: QueryCapabilities = {
  tagLimit: 2,
  overLimit: "source",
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
