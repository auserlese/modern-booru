import type { QueryCapabilities } from "../capabilities";

/**
 * Gelbooru (and Gelbooru 0.2 as Safebooru runs it). From the sites' search help: AND, `-`, `*` anywhere in a tag,
 * `rating:`, `score:`, `width:`, `height:` with comparisons, `sort:<field>:<asc|desc>` over id, score, width, height.
 * The help says `~` "currently does not work" on Gelbooru and spells OR as `( a ~ b )` on 0.2, so OR is decided here.
 * No tag limit is documented: 6 is assumed, minus the two exclusions Safe mode adds, so a limit that is really
 * lower only moves terms to local filtering. A logged in reader has no limit. Repeating a metatag "does not work", which `compile` already prevents
 * for orders and ratings. Unverified: whether `id:` works as a search term, so it is decided locally.
 */
export const gelbooruQuery: QueryCapabilities = {
  tagLimit: 4,
  credentialTagLimit: null,
  overLimit: "local",
  freeMetatags: [],
  metatags: { score: "score", width: "width", height: "height", rating: "rating" },
  orderPrefix: "sort:",
  orders: {
    id: { asc: "id:asc", desc: "id:desc" },
    score: { desc: "score:desc", asc: "score:asc" },
    width: { desc: "width:desc", asc: "width:asc" },
    height: { desc: "height:desc", asc: "height:asc" },
  },
  or: false,
  wildcards: true,
  rating: {
    values: { g: "general", s: "sensitive", q: "questionable", e: "explicit" },
    list: false,
  },
};
