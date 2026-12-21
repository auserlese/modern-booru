import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { data as withStatus, useParams, type LoaderFunctionArgs, type MetaFunction } from "react-router";

import { postDetailQuery, postNeighborsQuery, postTitle } from "~/entities/post";
import { ApiError, getQueryClient, prefetch, type Prefetched } from "~/shared/api";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { publicOrigin } from "~/shared/lib/public-origin";
import { postIdFromRoute } from "~/shared/lib/routes";
import { PostDetailRoute, postDetailClientLoader, usePostList } from "~/widgets/post-detail";

type Seo = { title: string; image: string | null; origin: string; missing?: boolean };

/** The card the grid already holds for this Post, when the visitor came from the grid. */
function titleFromGrid(id: string): string {
  const client = getQueryClient();
  const pages = client.getQueriesData<{ pages: { items: Parameters<typeof postTitle>[0][] }[] }>({
    queryKey: ["posts"],
  });
  const card = pages
    .flatMap(([, data]) => data?.pages ?? [])
    .flatMap((page) => page.items)
    .find((item) => item.id === id);

  return card ? postTitle(card) : m.meta_post({ id: id.slice(id.indexOf(":") + 1) });
}

/** The server asks for the Post so the address carries its title and picture; the page opens from the same answer. */
export async function loader({
  params,
  request,
}: LoaderFunctionArgs) {
  const id = postIdFromRoute(params.source, params.postId ?? "");
  let seo: Seo = { title: titleFromGrid(id), image: null, origin: publicOrigin(request) };

  const prefetched = await prefetch(async (client) => {
    let detail;

    try {
      detail = await client.fetchQuery(postDetailQuery(client, id));
    } catch (error) {
      // A Post the Source no longer has is a 404 for crawlers, not a page titled "Post 123".
      seo = { ...seo, missing: error instanceof ApiError && error.status === 404 };
      throw error;
    }

    const tag = (category: string) =>
      detail.post.tags.find((candidate) => candidate.category === category)?.name ?? null;
    const largest = detail.post.renditions.display.at(-1);

    seo = {
      ...seo,
      title: postTitle({ id, artist: tag("artist"), character: tag("character") }),
      image: largest ? `${seo.origin}${largest.url}` : null,
    };
  });

  const result: Prefetched & { seo: Seo } = { ...prefetched, seo };

  return seo.missing ? withStatus(result, { status: 404 }) : result;
}

/** Moving between Posts in the grid starts the Post's request and shows the title from the card already on screen. */
export function clientLoader(args: Parameters<typeof postDetailClientLoader>[0]): { seo: Seo } {
  postDetailClientLoader(args);

  return {
    seo: {
      title: titleFromGrid(postIdFromRoute(args.params.source, args.params.postId ?? "")),
      image: null,
      origin: "",
    },
  };
}

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta: MetaFunction<typeof loader> = ({ loaderData, params }) => {
  const seo = loaderData?.seo;
  const title = seo?.title ?? m.meta_post({ id: params.postId ?? "" });

  return [
    ...pageMeta(title, {
      description: m.meta_post_description({ title, source: params.source ?? "" }),
      noindex: seo?.missing,
    }),
    { property: "og:title", content: title },
    { property: "og:type", content: "article" },
    ...(seo?.image
      ? [
          { property: "og:image", content: seo.image },
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : []),
  ];
};

const NO_NEIGHBORS = { previous: null, next: null };

/**
 * A Post opened from Browse. Its neighbors come from the server walking the search, not from the grid behind it, so
 * Next keeps going past the last tile the grid loaded and works on a shared link too.
 */
export default function PostPage() {
  const { source, postId = "" } = useParams();
  const {
    search: { q, raw },
  } = usePostList();
  const client = useQueryClient();
  const id = postIdFromRoute(source, postId);
  const { data: neighbors = NO_NEIGHBORS } = useQuery(postNeighborsQuery(id, { q, raw }));

  // One step ahead in both directions, so the arrows are ready when the reader gets there.
  useEffect(() => {
    for (const neighbor of [neighbors.next, neighbors.previous]) {
      if (neighbor !== null) {
        void client.prefetchQuery(postNeighborsQuery(neighbor, { q, raw }));
      }
    }
  }, [client, neighbors.next, neighbors.previous, q, raw]);

  return <PostDetailRoute postId={id} neighbors={neighbors} />;
}
