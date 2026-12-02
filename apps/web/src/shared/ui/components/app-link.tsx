import { useForesight } from "@foresightjs/react";
import { type ComponentPropsWithRef, type Ref, useState } from "react";
import { Link, NavLink, PrefetchPageLinks, type To } from "react-router";

import { prefetchRouteData } from "~/shared/lib/route-prefetch";

/** Pages whose route chunk a prediction already asked for, so a hundred links to one route ask once. */
const warmed = new Set<string>();

const pathOf = (to: To): string =>
  (typeof to === "string" ? to : (to.pathname ?? "")).split(/[?#]/)[0] ?? "";

const hrefOf = (to: To): string =>
  typeof to === "string" ? to : `${to.pathname ?? ""}${to.search ?? ""}`;

/**
 * Registers a link with ForesightJS: when the pointer's trajectory, a keyboard focus or a scroll toward it says
 * the visitor is about to open it, the route's chunk is fetched. Nothing is fetched for a link nobody heads to.
 */
function usePredictivePrefetch(to: To, enabled: boolean) {
  const page = pathOf(to);
  const [asked, setAsked] = useState(() => warmed.has(page));
  const { elementRef } = useForesight<HTMLAnchorElement>({
    name: page,
    enabled: enabled && page.startsWith("/") && !asked,
    callback: () => {
      warmed.add(page);
      setAsked(true);
      prefetchRouteData(hrefOf(to));
    },
  });

  return {
    elementRef,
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
