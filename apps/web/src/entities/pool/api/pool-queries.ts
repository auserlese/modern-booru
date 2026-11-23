import { zGetPoolResponse, zListPoolPostsResponse, zListPoolsResponse } from "@nocturne/api-client";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { http, request, type SourceId } from "@/shared/api";

const firstPage = (): string | undefined => undefined;

export const POOL_PAGE_SIZE = 24;
export const POOL_POSTS_PAGE_SIZE = 30;

export const poolsQuery = ({ source, name }: { source: SourceId; name: string }) =>
  infiniteQueryOptions({
    queryKey: ["pools", source, name],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zListPoolsResponse,
        http
          .query({
            source,
            limit: POOL_PAGE_SIZE,
            ...(name ? { q: name } : {}),
            ...(pageParam ? { cursor: pageParam } : {}),
          })
          .options({ signal })
          .get("/pools")
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const poolQuery = (id: string) =>
  queryOptions({
    queryKey: ["pool", id],
    queryFn: ({ signal }) =>
      request(zGetPoolResponse, http.options({ signal }).get(`/pools/${encodeURIComponent(id)}`)),
  });

/** The Posts of one Pool in the Pool's own order. */
export const poolPostsQuery = (id: string) =>
  infiniteQueryOptions({
    queryKey: ["pool-posts", id],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zListPoolPostsResponse,
        http
          .query({
            limit: POOL_POSTS_PAGE_SIZE,
            ...(pageParam ? { cursor: pageParam } : {}),
          })
          .options({ signal })
          .get(`/pools/${encodeURIComponent(id)}/posts`)
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
