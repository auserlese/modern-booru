import { zGetPostDetailResponse, zListPostsResponse } from "@unibooru/api-client";
import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";

import {
  http,
  request,
  type Post,
  type PostCard,
  type PostDetail,
  type PostPage,
  type SourceId,
} from "~/shared/api";
import { GRID_PAGE_SIZE } from "~/shared/lib/grid-page-size";

export const PAGE_SIZE = GRID_PAGE_SIZE;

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
function findLoadedPost(client: QueryClient, id: string): PostCard | undefined {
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

/**
 * The Post as far as the grid knew it. What only the detail answer holds (dates, addresses, tag counts, the large
 * renditions) is left empty, and the thumbnail already on screen stands in for the large image until it arrives.
 */
function standIn({
  mine: _mine,
  artist,
  character,
  tagNames: _names,
  renditions,
  ...card
}: PostCard): Post {
  return {
    ...card,
    createdAt: "",
    originUrl: null,
    pageUrl: "",
    // The tile named the artist and the character; the rest of the tags come with the detail answer.
    tags: [
      ...(artist ? [{ name: artist, category: "artist" as const, postCount: null }] : []),
      ...(character ? [{ name: character, category: "character" as const, postCount: null }] : []),
    ],
    renditions: {
      thumb: renditions.thumb,
      poster: renditions.poster,
      placeholder: renditions.placeholder,
      display: renditions.thumb,
      displayAvif: null,
    },
  };
}

/**
 * The Post with its notes, the Source's capabilities and the viewer's own state on it, in one request. The grid's
 * copy of the Post stands in until it answers, with nothing else known yet. `onLoaded` runs before the answer is
 * stored, so whatever it fills is ready when the view first renders from it.
 */
export const postDetailQuery = (
  client: QueryClient,
  id: string,
  onLoaded?: (detail: PostDetail) => void
) =>
  queryOptions({
    queryKey: ["post", id, "detail"],
    queryFn: async ({ signal }) => {
      const detail = await request(
        zGetPostDetailResponse,
        http.options({ signal }).get(`/posts/${id}/detail`)
      );

      onLoaded?.(detail);

      return detail;
    },
    placeholderData: (): PostDetail | undefined => {
      const post = findLoadedPost(client, id);

      return post ? { post: standIn(post), capabilities: [], notes: null, mine: null } : undefined;
    },
  });
