
import "~/app/styles/global.css";

import { zGetMeResponse } from "@unibooru/api-client";
import { HydrationBoundary, hashKey, QueryClientProvider, type DehydratedState } from "@tanstack/react-query";
import { StrictMode, useEffect, useRef, useState } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useMatches, useNavigation, useRouteLoaderData, type LoaderFunctionArgs, type MiddlewareFunction } from "react-router";

import { useNonce } from "./nonce";
import { posthogConfig } from "./lib/posthog-config.server";
import { withRequestContext } from "./request-context.server";
import { dehydratedOf, getQueryClient, mergeDehydrated, prefetch } from "~/shared/api";
import { meQuery, useAccount, usePreferences, usePreferencesSync } from "~/entities/account";
import { sourcesQuery } from "~/entities/source";
import { ImportLocalDialog } from "~/features/import-local";
import { LiveUpdates } from "~/features/live-updates";
import { ShortcutsHost } from "~/features/shortcuts";
import { TopProgress } from "~/features/top-progress";
import { analyticsBootstrapScript, analyticsConfig, withAnalytics, type AnalyticsConfig } from "~/shared/analytics";
import { baseLocale, m } from "~/shared/i18n";
import { pageTitle } from "~/shared/lib/page-title";
import { canonicalUrl, jsonForScript, siteStructuredData } from "~/shared/lib/seo";
import { siteOrigin } from "~/shared/lib/sitemap";
import { Toaster } from "~/shared/ui/primitives/sonner";
import { TooltipProvider } from "~/shared/ui/primitives/tooltip";
import { themeBootstrapScript, themeClass, type Theme } from "~/shared/storage";

import monoFontCss from "@fontsource-variable/jetbrains-mono/index.css?url";
import interFontCss from "@fontsource-variable/inter/index.css?url";

// oxlint-disable-next-line react/only-export-components -- `middleware` is a React Router route module export
export const middleware: MiddlewareFunction<Response>[] = [
  ({ request }, next) => withRequestContext(request, next),
];

// What every page shows around its own content: who is looking and which Sources exist.
// oxlint-disable-next-line react/only-export-components -- `loader` is a React Router route module export
export const loader = async ({ request }: LoaderFunctionArgs) => ({
  ...(await prefetch((client) => Promise.all([client.prefetchQuery(meQuery), client.prefetchQuery(sourcesQuery)]))),
  origin: siteOrigin(request),
  analytics: analyticsConfig(posthogConfig),
});

// After the first load the browser keeps those in its own cache, so a navigation never asks the server for them.
// oxlint-disable-next-line react/only-export-components -- `clientLoader` is a React Router route module export
export const clientLoader = () => null;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => [{ title: pageTitle() }, { name: "description", content: m.seo_site_description() }];

/** What a search engine and a link preview read from every page: its one address, the site's name and logo. Absent when the server could not say which address people use. */
function SiteHead() {
  const origin = useRouteLoaderData<{ origin?: string }>("root")?.origin;
  const { pathname } = useLocation();

  if (!origin) {
    return null;
  }

  return (
    <>
      <link
        rel="canonical"
        href={canonicalUrl(origin, pathname)}
      />
      <meta
        property="og:site_name"
        content={m.app_name()}
      />
      <meta
        property="og:type"
        content="website"
      />
      <meta
        property="og:url"
        content={canonicalUrl(origin, pathname)}
      />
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
  const me = data?.dehydrated?.queries.find((query) => query.queryHash === hashKey(meQuery.queryKey));
  const parsed = zGetMeResponse.safeParse(me?.state.data);

  return parsed.success && parsed.data.account ? parsed.data.preferences?.preferences.theme : undefined;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const nonce = useNonce();
  const rootData = useRouteLoaderData<{ dehydrated?: DehydratedState; analytics?: AnalyticsConfig | null }>("root");
  const theme = serverTheme(rootData);
  const analytics = rootData?.analytics;

  return (
    <html
      lang={baseLocale}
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

        {/* The monospace face is for small labels: its stylesheet (and the font files it names) is added once the page has loaded, so the first screen's bytes go to what is on it. The labels use the system's monospace until then. */}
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

        {/* PostHog's queueing stub, then its SDK once the page has loaded: it does not wait for the app, which hydrates on the first interaction. */}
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

/** Keeps the browser analytics identity aligned with the authenticated account session. */
function PostHogIdentity() {
  const { account, isPending } = useAccount();
  const previousAccountId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPending) {
      return;
    }

    const accountId = account?.id ?? null;

    if (accountId === previousAccountId.current) {
      return;
    }

    if (previousAccountId.current) {
      withAnalytics((posthog) => posthog.reset());
    }

    if (account) {
      withAnalytics((posthog) => posthog.identify(account.id, { username: account.username }));
    }

    previousAccountId.current = accountId;
  }, [account, isPending]);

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

export default function Root() {
  const [client] = useState(getQueryClient);

  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <TooltipProvider delay={250}>
          <HydrateLoaderData>
            <PreferencesSync />
            <PostHogIdentity />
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
