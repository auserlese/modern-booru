import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";

export const collectionTitle = (collection: Collection) =>
  collection.kind === "favorites" ? m.collection_favorites() : collection.name;

/** Where a Collection opens; Favorites has a fixed address, so it does not depend on its id. */
export const collectionHref = (collection: Collection) =>
  `/collections/${collection.kind === "favorites" ? "favorites" : collection.id}`;
