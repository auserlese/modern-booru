import { index, layout, prefix, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  route("healthz", "../pages/healthz/route.ts"),
  route("robots.txt", "../pages/robots/route.ts"),
  route("sitemap.xml", "../pages/sitemap.xml/route.ts"),
  layout("../pages/auth/page.tsx", [
    ...prefix("auth", [
      route("verify", "../pages/auth.verify/page.tsx"),
      route("verified", "../pages/auth.verified/page.tsx"),
      route("recover", "../pages/auth.recover/page.tsx"),
      route("reset", "../pages/auth.reset/page.tsx"),
    ]),
    // The two entry points have one public address each; the old `/auth/...` ones redirect here.
    route("login", "../pages/auth.login/page.tsx"),
    route("register", "../pages/auth.register/page.tsx"),
  ]),
  route("auth/login", "../pages/auth.redirect/route.ts", { id: "auth-login-redirect" }),
  route("auth/register", "../pages/auth.redirect/route.ts", { id: "auth-register-redirect" }),
  // The home page is the default Source's browse page, served at `/` so it is a page of its own and not a redirect.
  index("../pages/$source._index/page.tsx", { id: "home" }),
  route("about", "../pages/about/page.tsx"),
  route("terms", "../pages/terms/page.tsx"),
  route("rules", "../pages/rules/page.tsx"),
  route("following", "../pages/following/page.tsx", [
    route(":source/posts/:postId", "../pages/following.$source.posts.$postId/page.tsx"),
  ]),
  route("settings", "../pages/settings/page.tsx", [
    index("../pages/settings._index/page.tsx"),
    route("sources", "../pages/settings.sources/page.tsx"),
    route("taste", "../pages/settings.taste/page.tsx", [
      route("posts/:source/:postId", "../pages/settings.taste.posts.$source.$postId/page.tsx"),
    ]),
    route("sources/:source/setup", "../pages/settings.sources.$source.setup/page.tsx"),
  ]),
  route("admin", "../pages/admin/page.tsx", [
    index("../pages/admin._index/page.tsx"),
    route("users", "../pages/admin.users/page.tsx", [route(":username", "../pages/admin.users.$username/page.tsx")]),
    route("roles", "../pages/admin.roles/page.tsx", [route(":key", "../pages/admin.roles.$key/page.tsx")]),
    route("audit", "../pages/admin.audit/page.tsx"),
  ]),
  route("collections", "../pages/collections/page.tsx"),
  route("collections/:id", "../pages/collections.$id/page.tsx", [
    route("posts/:source/:postId", "../pages/collections.$id.posts.$source.$postId/page.tsx"),
  ]),
  route(":source", "../pages/$source/page.tsx", [
    route("", "../pages/$source._index/page.tsx", [
      route("posts/:postId", "../pages/$source.posts.$postId/page.tsx"),
    ]),
    route("for-you", "../pages/$source.for-you/page.tsx", [
      route("posts/:postId", "../pages/$source.for-you.posts.$postId/page.tsx"),
    ]),
    route("pools", "../pages/$source.pools/page.tsx", [
      route(":poolId", "../pages/$source.pools.$poolId/page.tsx", [
        route("posts/:postId", "../pages/$source.pools.$poolId.posts.$postId/page.tsx"),
      ]),
    ]),
  ]),
] satisfies RouteConfig;
