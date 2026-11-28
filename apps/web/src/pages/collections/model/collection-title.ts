import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";

export const collectionTitle = (collection: Collection) =>
  collection.kind === "favorites" ? m.collection_favorites() : collection.name;
