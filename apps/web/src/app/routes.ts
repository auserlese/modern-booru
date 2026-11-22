import { type RouteConfig, route } from "@react-router/dev/routes";

export default [
  // The browse page is the layout: its grid stays mounted while the post route renders over it.
  route("/", "../pages/browse/index.ts", [route("posts/:postId", "../pages/post/index.ts")]),
] satisfies RouteConfig;
