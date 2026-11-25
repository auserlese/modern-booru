import { zGetPostResponse, zListPostsResponse } from "@nocturne/api-client";
import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";

import { http, request, type Post, type PostPage, type SourceId } from "@/shared/api";

export const PAGE_SIZE = 50;

/** The first page has no cursor. */
const firstPage = (): string | undefined => undefined;

export const postsQuery = ({ source, q, raw }: { source: SourceId; q: string; raw: boolean }) =>
  infiniteQueryOptions({
    queryKey: ["posts", source, q, raw],
    initialPageParam: firstPage(),
    queryFn: ({ pageParam, signal }) =>
      request(
        zListPostsResponse,
        http
          .query({
            source,
            q,
            limit: PAGE_SIZE,
            ...(raw ? { raw: "true" } : {}),
            ...(pageParam ? { cursor: pageParam } : {}),
          })
          .options({ signal })
          .get("/posts")
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

/** A post the grid already loaded, so the detail view can paint before its own request returns. */
function findLoadedPost(client: QueryClient, id: string): Post | undefined {
  const pages = client.getQueriesData<{ pages: PostPage[] }>({ queryKey: ["posts"] });

  for (const [, data] of pages) {
    for (const page of data?.pages ?? []) {
      const found = page.items.find((post) => post.id === id);

      if (found) {
        return found;
      }
    }
  }

  return undefined;
}

export const postQuery = (client: QueryClient, id: string) =>
  queryOptions({
    queryKey: ["post", id],
    queryFn: ({ signal }) =>
      request(zGetPostResponse, http.options({ signal }).get(`/posts/${encodeURIComponent(id)}`)),
    placeholderData: () => findLoadedPost(client, id),
  });
