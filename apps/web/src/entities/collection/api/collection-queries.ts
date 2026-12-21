import {
  zAddCollectionItemResponse,
  zBatchCollectionItemsResponse,
  zCreateCollectionResponse,
  zGetMembershipResponse,
  zListCollectionItemsResponse,
  zListCollectionsResponse,
  zRenameCollectionResponse,
} from "@unibooru/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent } from "~/shared/api";
import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";
import { GRID_PAGE_SIZE } from "~/shared/lib/grid-page-size";

export const collectionsKey = ["collections"] as const;
export const membershipKey = ["membership"] as const;
export const collectionItemsKey = ["collection-items"] as const;

/** The path id of the Account's Favorites; the API accepts it in place of the uuid. */
export const FAVORITES = "favorites";

export const collectionsQuery = queryOptions({
  queryKey: collectionsKey,
  queryFn: ({ signal }) =>
    request(zListCollectionsResponse, http.options({ signal }).get("/collections")),
  staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
});

/** Which Collections hold each of these Posts (at most 100 ids). */
export const membershipQuery = (postIds: readonly string[], enabled: boolean) =>
  queryOptions({
    queryKey: [...membershipKey, postIds],
    queryFn: ({ signal }) =>
      request(
        zGetMembershipResponse,
        http
          .options({ signal })
          .query({ postIds: postIds.join(",") })
          .get("/collections/membership")
      ),
    staleTime: inMilliseconds(1, TIME_UNIT.MINUTE),
    enabled,
  });

/** The first page has no cursor. */
const firstPage = (): string | undefined => undefined;

export const COLLECTION_PAGE_SIZE = GRID_PAGE_SIZE;

export type ItemSort = "newest" | "oldest";

/** How a Collection's items are read: the order, and optionally only one Source's. */
export type ItemView = { sort: ItemSort; source: string | null };

export const DEFAULT_ITEM_VIEW: ItemView = { sort: "newest", source: null };

export const collectionItemsQuery = (id: string, view: ItemView = DEFAULT_ITEM_VIEW) =>
  infiniteQueryOptions({
    queryKey: [...collectionItemsKey, id, view.sort, view.source],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zListCollectionItemsResponse,
        http
          .options({ signal })
          .query({
            limit: COLLECTION_PAGE_SIZE,
            ...(view.sort === "oldest" ? { sort: view.sort } : {}),
            ...(view.source ? { source: view.source } : {}),
            ...(pageParam ? { cursor: pageParam } : {}),
          })
          .get(`/collections/${id}/items`)
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const createCollection = (name: string) =>
  request(zCreateCollectionResponse, http.url("/collections").json({ name }).post());

export const renameCollection = (id: string, name: string) =>
  request(zRenameCollectionResponse, http.url(`/collections/${id}`).json({ name }).patch());

export const deleteCollection = (id: string) =>
  requestNoContent(http.url(`/collections/${id}`).delete());

export const addCollectionItem = (id: string, postId: string) =>
  request(zAddCollectionItemResponse, http.url(`/collections/${id}/items/${postId}`).put());

export const removeCollectionItem = (id: string, postId: string) =>
  requestNoContent(http.url(`/collections/${id}/items/${postId}`).delete());

/** The most Posts one batch call takes. */
export const BATCH_MAX = 100;

export type BatchAction = "remove" | "copy" | "move";

export const batchCollectionItems = (
  id: string,
  body: { action: BatchAction; postIds: string[]; to?: string }
) =>
  request(
    zBatchCollectionItemsResponse,
    http.url(`/collections/${id}/items/batch`).json(body).post()
  );
