import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  route("login", "../pages/auth/login.ts"),
  route("register", "../pages/auth/register.ts"),
  route("verify", "../pages/auth/verify.ts"),
  route("verified", "../pages/auth/verified.ts"),
  route("recover", "../pages/auth/recover.ts"),
  route("reset", "../pages/auth/reset.ts"),
  route("terms", "../pages/legal/terms.ts"),
  route("rules", "../pages/legal/rules.ts"),
  route("following", "../pages/following/index.ts"),
  route("pools", "../pages/pools/index.ts", [route(":poolId", "../pages/pools/reader.ts")]),
  route("settings", "../pages/settings/index.ts", [
    index("../pages/settings/general.ts"),
    route("sources", "../pages/settings/sources.ts"),
  ]),
  route("collections", "../pages/collections/index.ts"),
  route("collections/:id", "../pages/collections/collection.ts", [
    route("posts/:postId", "../pages/collections/post.ts"),
  ]),
  // The browse page is the layout: its grid stays mounted while the post route renders over it.
  route("/", "../pages/browse/index.ts", [route("posts/:postId", "../pages/post/index.ts")]),
] satisfies RouteConfig;
