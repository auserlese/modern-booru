import { type ComponentPropsWithRef, type Ref, useCallback, useEffect, useRef, useState } from "react";
import type { ForesightManager } from "@foresightjs/react";
import { Link, NavLink, PrefetchPageLinks, type To } from "react-router";

import { prefetchRouteData } from "~/shared/lib/route-prefetch";

/** Pages whose route chunk a prediction already asked for, so a hundred links to one route ask once. */
const warmed = new Set<string>();

const pathOf = (to: To): string =>
  (typeof to === "string" ? to : (to.pathname ?? "")).split(/[?#]/)[0] ?? "";

const hrefOf = (to: To): string =>
  typeof to === "string" ? to : `${to.pathname ?? ""}${to.search ?? ""}`;

type Manager = typeof ForesightManager;

let manager: Promise<Manager> | undefined;

/** ForesightJS is loaded once the browser is idle: predicting a pointer is no use before the page is usable. */
function loadManager(): Promise<Manager> {
  manager ??= new Promise<Manager>((resolve) => {
    const load = () => {
      void import("@foresightjs/react").then((module) => {
        resolve(module.ForesightManager);
      });
    };

    if ("requestIdleCallback" in window) {
      requestIdleCallback(load, { timeout: 3000 });
    } else {
      setTimeout(load, 1500);
    }
  });

  return manager;
}

/**
 * Registers a link with ForesightJS: when the pointer's trajectory, a keyboard focus or a scroll toward it says
 * the visitor is about to open it, the route's chunk is fetched. Nothing is fetched for a link nobody heads to.
 */
function usePredictivePrefetch(to: To, enabled: boolean) {
  const page = pathOf(to);
  const [asked, setAsked] = useState(() => warmed.has(page));
  const [element, setElement] = useState<HTMLAnchorElement | null>(null);
  const callback = useRef(() => {});
  const href = hrefOf(to);

  useEffect(() => {
    callback.current = () => {
      warmed.add(page);
      setAsked(true);
      prefetchRouteData(href);
    };
  }, [page, href]);

  const active = enabled && page.startsWith("/") && !asked;

  useEffect(() => {
    if (!element || !active) {
      return undefined;
    }

    let cancelled = false;
    let unregister: (() => void) | undefined;

    void loadManager().then((foresight) => {
      if (!cancelled) {
        const registered = foresight.instance.register({
          element,
          name: page,
          callback: () => {
            callback.current();
          },
        });

        unregister = () => {
          registered.unregister();
        };
      }
    });

    return () => {
      cancelled = true;
      unregister?.();
    };
  }, [element, active, page]);

  return {
    elementRef: useCallback((node: HTMLAnchorElement | null) => {
      setElement(node);
    }, []),
    prefetch: asked && page.startsWith("/") ? <PrefetchPageLinks page={page} /> : null,
  };
}

type Prefetching = { prefetch?: boolean };

const assignRef = (ref: Ref<HTMLAnchorElement> | undefined, node: HTMLAnchorElement | null) => {
  if (typeof ref === "function") {
    ref(node);
  } else if (ref) {
    ref.current = node;
  }
};

/**
 * The only link the app uses for its own routes. A router `Link` that also prefetches the destination when
 * ForesightJS predicts the visitor is heading for it. Pass `prefetch={false}` to opt a link out.
 */
export function AppLink({
  prefetch = true,
  ref,
  to,
  ...props
}: Omit<ComponentPropsWithRef<typeof Link>, "prefetch"> & Prefetching) {
  const predicted = usePredictivePrefetch(to, prefetch);

  return (
    <>
      <Link
        {...props}
        to={to}
        prefetch="none"
        ref={(node) => {
          predicted.elementRef(node);

          assignRef(ref, node);
        }}
      />
      {predicted.prefetch}
    </>
  );
}

/** `AppLink` that knows whether it points at the current page, for the header tabs. */
export function AppNavLink({
  prefetch = true,
  ref,
  to,
  ...props
}: Omit<ComponentPropsWithRef<typeof NavLink>, "prefetch"> & Prefetching) {
  const predicted = usePredictivePrefetch(to, prefetch);

  return (
    <>
      <NavLink
        {...props}
        to={to}
        prefetch="none"
        ref={(node) => {
          predicted.elementRef(node);

          assignRef(ref, node);
        }}
      />
      {predicted.prefetch}
    </>
  );
}
