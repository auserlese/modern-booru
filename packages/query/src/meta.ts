import {
  type NumericKey,
  type OrderField,
  type SetKey,
  numericKeys,
  orderFields,
  setKeys,
} from "./ast";

/** What the user may type before the colon, mapped to the key we model. Singular and Danbooru spellings included. */
export const metaKeyAliases: Readonly<Record<string, NumericKey | SetKey>> = {
  score: "score",
  favs: "favs",
  favcount: "favs",
  comments: "comments",
  comment_count: "comments",
  width: "width",
  height: "height",
  id: "id",
  pool: "pool",
  rating: "rating",
  type: "type",
  filetype: "type",
};

export const orderAliases: Readonly<Record<string, OrderField>> = {
  id: "id",
  score: "score",
  favs: "favs",
  favcount: "favs",
  comments: "comments",
  comment: "comments",
  width: "width",
  height: "height",
  random: "random",
};

export const ratingAliases: Readonly<Record<string, string>> = {
  g: "g",
  general: "g",
  s: "s",
  sensitive: "s",
  q: "q",
  questionable: "q",
  e: "e",
  explicit: "e",
};

export function isNumericKey(key: string): key is NumericKey {
  return numericKeys.some((candidate) => candidate === key);
}

export function isSetKey(key: string): key is SetKey {
  return setKeys.some((candidate) => candidate === key);
}

export function isOrderField(field: string): field is OrderField {
  return orderFields.some((candidate) => candidate === field);
}
