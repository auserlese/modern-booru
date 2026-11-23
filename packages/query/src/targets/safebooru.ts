import type { QueryCapabilities } from "../capabilities";
import { gelbooruQuery } from "./gelbooru";

/**
 * Safebooru runs Gelbooru 0.2, whose search help matches Gelbooru's except for OR, spelled `( a ~ b )`, which we
 * decide here like Gelbooru's. Its posts say `general`, `questionable` and `explicit` (seen in the API's own
 * answer; the help page still says `safe`). The search spellings of the four ratings are assumed to be the words
 * posts carry, and Safe mode uses only `-rating:questionable -rating:explicit`, which the help page documents.
 * Tag limit and metatag support are assumed as on Gelbooru (the help states neither), which can only move
 * terms to local filtering.
 */
export const safebooruQuery: QueryCapabilities = gelbooruQuery;
