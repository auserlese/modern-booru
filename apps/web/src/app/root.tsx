import "~/app/styles/global.css";

import { zGetMeResponse } from "@unibooru/api-client";
import {
  HydrationBoundary,
  hashKey,
  QueryClientProvider,
  type DehydratedState,
} from "@tanstack/react-query";
import { StrictMode, useState } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useMatches,
  useNavigation,
  useRouteLoaderData,
  type LoaderFunctionArgs,
  type MiddlewareFunction,
} from "react-router";

import { redirectWwwToApex } from "./canonical-host.server";
import { useNonce } from "./nonce";
import { posthogConfig } from "./lib/posthog-config.server";
import { AnalyticsContext } from "./AnalyticsContext";
import { withRequestContext } from "./request-context.server";
import { dehydratedOf, getQueryClient, mergeDehydrated, prefetch } from "~/shared/api";
import { meQuery, usePreferences, usePreferencesSync } from "~/entities/account";
import { isOwner, loadAbility } from "~/entities/admin";
import { sourcesQuery } from "~/entities/source";
import { ImportLocalDialog } from "~/features/import-local";
import { LiveUpdates } from "~/features/live-updates";
import { ShortcutsHost } from "~/features/shortcuts";
import { TopProgress } from "~/features/top-progress";
import {
  analyticsBootstrapScript,
  analyticsConfig,
  type AnalyticsConfig,
} from "~/shared/analytics";
import { getLocale, m } from "~/shared/i18n";
import { pageTitle } from "~/shared/lib/page-title";
import { canonicalUrl, indexingOf, jsonForScript, siteStructuredData } from "~/shared/lib/seo";
import { siteOrigin } from "~/shared/lib/sitemap";
import { Toaster } from "~/shared/ui/primitives/sonner";
import { TooltipProvider } from "~/shared/ui/primitives/tooltip";
import { themeBootstrapScript, themeClass, type Theme } from "~/shared/storage";

import monoFontCss from "@fontsource-variable/jetbrains-mono/index.css?url";
import interFontCss from "@fontsource-variable/inter/index.css?url";

// oxlint-disable-next-line react/only-export-components -- `middleware` is a React Router route module export
export const middleware: MiddlewareFunction<Response>[] = [
  ({ request }, next) => redirectWwwToApex(request) ?? withRequestContext(request, next),
];

// What every page shows around its own content: who is looking and which Sources exist.
// The owner gets no analytics script, so their own use never mixes with visitors'.
// oxlint-disable-next-line react/only-export-components -- `loader` is a React Router route module export
export const loader = async ({ request }: LoaderFunctionArgs) => {
  let owner = false;
  const prefetched = await prefetch(async (client) => {
    await Promise.all([client.prefetchQuery(meQuery), client.prefetchQuery(sourcesQuery)]);
    owner = isOwner(await loadAbility(client));
  });

  return {
    ...prefetched,
    origin: siteOrigin(request),
    analytics: owner ? null : analyticsConfig(posthogConfig),
  };
};

// After the first load the browser keeps those in its own cache, so a navigation never asks the server for them.
// oxlint-disable-next-line react/only-export-components -- `clientLoader` is a React Router route module export
export const clientLoader = () => null;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => [
  { title: pageTitle() },
  { name: "description", content: m.seo_site_description() },
];

/** What a search engine and a link preview read from every page: its one address, the site's name and logo. Absent when the server could not say which address people use. */
function SiteHead() {
  const origin = useRouteLoaderData<{ origin?: string }>("root")?.origin;
  const { pathname } = useLocation();
  const indexing = useMatches()
    .map((match) => indexingOf(match.loaderData))
    .findLast((found) => found);

  if (!origin) {
    return null;
  }

  // A page that says it has no address of its own (a search nobody lists) points nowhere, and asks to stay out.
  const canonical = indexing
    ? indexing.canonical
      ? new URL(indexing.canonical, origin).href
      : null
    : canonicalUrl(origin, pathname);

  return (
    <>
      {indexing && !indexing.indexable && (
        <meta
          name="robots"
          content="noindex, follow"
        />
      )}
      {canonical && (
        <link
          rel="canonical"
          href={canonical}
        />
      )}
      <meta
        property="og:site_name"
        content={m.app_name()}
      />
      <meta
        property="og:type"
        content="website"
      />
      {canonical && (
        <meta
          property="og:url"
          content={canonical}
        />
      )}
      <meta
        property="og:image"
        content={`${origin}/og-image.png`}
      />
      <meta
        name="twitter:card"
        content="summary_large_image"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonForScript(siteStructuredData(origin)) }}
      />
    </>
  );
}

/** The theme the server already knows: a signed-in visitor's own. Anonymous visitors keep theirs in the browser, so the bootstrap script sets it. */
function serverTheme(data: { dehydrated?: DehydratedState } | undefined): Theme | undefined {
  const me = data?.dehydrated?.queries.find(
    (query) => query.queryHash === hashKey(meQuery.queryKey)
  );
  const parsed = zGetMeResponse.safeParse(me?.state.data);

  return parsed.success && parsed.data.account
    ? parsed.data.preferences?.preferences.theme
    : undefined;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const nonce = useNonce();
  const rootData = useRouteLoaderData<{
    dehydrated?: DehydratedState;
    analytics?: AnalyticsConfig | null;
  }>("root");
  const theme = serverTheme(rootData);
  // The language the page is actually written in, so a browser only offers to translate when that is needed.
  const locale = getLocale();
  const analytics = rootData?.analytics;

  return (
    <html
      lang={locale}
      className={theme ? themeClass(theme) : undefined}
      suppressHydrationWarning
    >
      <head>
        <meta charSet="UTF-8" />

        <link
          rel="icon"
          type="image/svg+xml"
          href="/favicon.svg"
        />
        <link
          rel="icon"
          type="image/png"
          sizes="48x48"
          href="/favicon-48.png"
        />
        <link
          rel="apple-touch-icon"
          href="/apple-touch-icon.png"
        />

        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, viewport-fit=cover"
        />

        {/* The labels use the system's faces until these load, after the page itself (see deferredStylesheets). */}
        <meta
          name="deferred-stylesheet"
          content={monoFontCss}
        />
        <meta
          name="deferred-stylesheet"
          content={interFontCss}
        />

        {/* Before anything paints: the stored theme goes on the root element, so a reload never flashes dark. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript }}
        />

        {/* PostHog's queueing stub, then its SDK once the page has loaded: it does not wait for the app to hydrate. */}
        {analytics ? (
          <script
            nonce={nonce}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: analyticsBootstrapScript(analytics) }}
          />
        ) : null}

        <Meta />
        <SiteHead />
        <Links />
      </head>

      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

function PreferencesSync() {
  usePreferencesSync();

  return null;
}

function NavigationProgress() {
  const navigation = useNavigation();

  return <TopProgress pending={navigation.state !== "idle"} />;
}

function AppToaster() {
  const { preferences } = usePreferences();

  return <Toaster theme={preferences.theme === "light" ? "light" : "dark"} />;
}

/** Every loader that prefetched hands over its cache; this puts them all in the page's own before anything reads it. It must wrap every reader: a query created first (even pending) is only filled in an effect, which the server never runs. */
function HydrateLoaderData({ children }: { children: React.ReactNode }) {
  const matches = useMatches();
  const state = mergeDehydrated(matches.map((match) => dehydratedOf(match.loaderData)));

  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}

// oxlint-disable-next-line react/only-export-components -- `ErrorBoundary` is a React Router route module export
export { RootError as ErrorBoundary } from "./root-error";

export default function Root() {
  const [client] = useState(getQueryClient);

  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <TooltipProvider delay={250}>
          <HydrateLoaderData>
            <PreferencesSync />
            <AnalyticsContext />
            <NavigationProgress />
            <LiveUpdates />
            <ImportLocalDialog />
            <ShortcutsHost />
            <Outlet />
            <AppToaster />
          </HydrateLoaderData>
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
