import type { QueryCapabilities } from "../capabilities";
import { gelbooruQuery } from "./gelbooru";

/**
 * Safebooru runs Gelbooru 0.2, whose search help matches Gelbooru's except for OR, spelled `( a ~ b )`, which we
 * decide here like Gelbooru's. The documented ratings are `safe`, `questionable` and `explicit`: there is no general
 * rating, so asking for `g` is decided here. Tag limit and metatag support are assumed as on Gelbooru (the help
 * states neither), which can only move terms to local filtering.
 */
export const safebooruQuery: QueryCapabilities = {
  ...gelbooruQuery,
  rating: { values: { s: "safe", q: "questionable", e: "explicit" }, list: false },
};
