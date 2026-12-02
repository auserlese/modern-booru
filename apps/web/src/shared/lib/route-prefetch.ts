import { matchRoutes, type DataRouteObject } from "react-router";

type Manifest = { routes: Record<string, { module: string; hasClientLoader: boolean } | undefined> };
type ClientLoader = (args: { request: Request; params: Record<string, string | undefined>; context: undefined }) => unknown;

type RouterGlobals = {
  __reactRouterDataRouter?: { routes: DataRouteObject[] };
  __reactRouterManifest?: Manifest;
};

/**
 * Runs the client loaders of the routes an address would open, which start their requests in the browser's cache
 * without waiting for them. The router offers no way to run a route's loader before navigating, so this reads the
 * router and manifest it publishes on `window` and does nothing when they are not there.
 */
export function prefetchRouteData(href: string): void {
  // oxlint-disable-next-line no-underscore-dangle, consistent-type-assertions, no-unsafe-type-assertion -- the globals React Router publishes
  const { __reactRouterDataRouter: router, __reactRouterManifest: manifest } = window as RouterGlobals;

  if (!router || !manifest) {
    return;
  }

  const url = new URL(href, window.location.origin);

  for (const match of matchRoutes(router.routes, url.pathname) ?? []) {
    const entry = manifest.routes[match.route.id];

    if (entry?.hasClientLoader) {
      void import(/* @vite-ignore */ entry.module)
        .then((module: { clientLoader?: ClientLoader }) =>
          module.clientLoader?.({ request: new Request(url), params: match.params, context: undefined })
        )
        .catch(() => undefined);
    }
  }
}
