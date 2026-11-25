import {
  zAddCollectionItemResponse,
  zCreateCollectionResponse,
  zGetMembershipResponse,
  zListCollectionItemsResponse,
  zListCollectionsResponse,
  zRenameCollectionResponse,
} from "@nocturne/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, requestNoContent } from "@/shared/api";
import { inMilliseconds, TIME_UNIT } from "@/shared/lib/duration";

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

export const COLLECTION_PAGE_SIZE = 30;

export const collectionItemsQuery = (id: string) =>
  infiniteQueryOptions({
    queryKey: [...collectionItemsKey, id],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zListCollectionItemsResponse,
        http
          .options({ signal })
          .query({ limit: COLLECTION_PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) })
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
  request(
    zAddCollectionItemResponse,
    http.url(`/collections/${id}/items/${encodeURIComponent(postId)}`).put()
  );

export const removeCollectionItem = (id: string, postId: string) =>
  requestNoContent(http.url(`/collections/${id}/items/${encodeURIComponent(postId)}`).delete());
