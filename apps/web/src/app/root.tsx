import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import "~/app/styles/global.css";

import { HydrationBoundary, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useRef, useState } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useMatches, useNavigation, useRouteLoaderData, type LoaderFunctionArgs, type MiddlewareFunction } from "react-router";
import { usePostHog } from "@posthog/react";

import { withRequestContext } from "./request-context.server";
import { dehydratedOf, getQueryClient, mergeDehydrated, prefetch } from "~/shared/api";
import { meQuery, useAccount, usePreferences, usePreferencesSync } from "~/entities/account";
import { sourcesQuery } from "~/entities/source";
import { ImportLocalDialog } from "~/features/import-local";
import { LiveUpdates } from "~/features/live-updates";
import { ShortcutsHost } from "~/features/shortcuts";
import { TopProgress } from "~/features/top-progress";
import { baseLocale, m } from "~/shared/i18n";
import { pageTitle } from "~/shared/lib/page-title";
import { canonicalUrl, jsonForScript, siteStructuredData } from "~/shared/lib/seo";
import { siteOrigin } from "~/shared/lib/sitemap";
import { Toaster } from "~/shared/ui/primitives/sonner";
import { TooltipProvider } from "~/shared/ui/primitives/tooltip";
import { themeBootstrapScript } from "~/shared/storage";

import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import jetbrainsMonoLatin from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";

// oxlint-disable-next-line react/only-export-components -- `links` is a React Router route module export
export const links = () => [interLatin, jetbrainsMonoLatin].map((href) => ({
  rel: "preload",
  as: "font",
  type: "font/woff2",
  href,
  crossOrigin: "anonymous" as const,
}));

// oxlint-disable-next-line react/only-export-components -- `middleware` is a React Router route module export
export const middleware: MiddlewareFunction<Response>[] = [
  ({ request }, next) => withRequestContext(request, next),
];

// What every page shows around its own content: who is looking and which Sources exist.
// oxlint-disable-next-line react/only-export-components -- `loader` is a React Router route module export
export const loader = async ({ request }: LoaderFunctionArgs) => ({
  ...(await prefetch((client) => Promise.all([client.prefetchQuery(meQuery), client.prefetchQuery(sourcesQuery)]))),
  origin: siteOrigin(request),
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

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={baseLocale}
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
          content="width=device-width, initial-scale=1.0"
        />

        {/* Before anything paints: the stored theme goes on the root element, so a reload never flashes dark. */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript }}
        />
        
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
  const posthog = usePostHog();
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
      posthog?.reset();
    }

    if (account) {
      posthog?.identify(account.id, {
        email: account.email,
        username: account.username,
      });
    }

    previousAccountId.current = accountId;
  }, [account, isPending, posthog]);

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

/** Every loader that prefetched hands over its cache; this puts them all in the page's own before it renders. */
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
          <PreferencesSync />
          <PostHogIdentity />
          <NavigationProgress />
          <LiveUpdates />
          <ImportLocalDialog />
          <ShortcutsHost />
          <HydrateLoaderData>
            <Outlet />
          </HydrateLoaderData>
          <AppToaster />
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
