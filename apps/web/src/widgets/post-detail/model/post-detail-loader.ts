import { postDetailQuery, preloadPostMedia } from "~/entities/post";
import { routePrefetch } from "~/shared/api";
import { postIdFromRoute } from "~/shared/lib/routes";

const route = routePrefetch(async (client, { params }) => {
  const query = postDetailQuery(client, postIdFromRoute(params.source, params.postId ?? ""));

  await client.prefetchQuery(query);

  if (typeof document !== "undefined") {
    const detail = client.getQueryData(query.queryKey);

    if (detail) {
      preloadPostMedia(detail.post);
    }
  }
});

/** The Post an address opens; the detail routes of every list share these loaders. */
export const postDetailLoader = route.loader;
export const postDetailClientLoader = route.clientLoader;
