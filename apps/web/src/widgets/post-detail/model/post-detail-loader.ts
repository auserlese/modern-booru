import { postDetailQuery } from "~/entities/post";
import { routePrefetch } from "~/shared/api";
import { postIdFromRoute } from "~/shared/lib/routes";

const route = routePrefetch(async (client, { params }) => {
  await client.prefetchQuery(postDetailQuery(client, postIdFromRoute(params.source, params.postId ?? "")));
});

/** The Post an address opens; the detail routes of every list share these loaders. */
export const postDetailLoader = route.loader;
export const postDetailClientLoader = route.clientLoader;
