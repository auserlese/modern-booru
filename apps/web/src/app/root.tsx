import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import "~/app/styles/global.css";

import { HydrationBoundary, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useState } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useMatches, useNavigation, type MiddlewareFunction } from "react-router";

import { withRequestContext } from "./request-context.server";
import { dehydratedOf, getQueryClient, mergeDehydrated, prefetch } from "~/shared/api";
import { meQuery, usePreferences, usePreferencesSync } from "~/entities/account";
import { sourcesQuery } from "~/entities/source";
import { ImportLocalDialog } from "~/features/import-local";
import { LiveUpdates } from "~/features/live-updates";
import { ShortcutsHost } from "~/features/shortcuts";
import { TopProgress } from "~/features/top-progress";
import { baseLocale, m } from "~/shared/i18n";
import { pageTitle } from "~/shared/lib/page-title";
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
export const loader = () =>
  prefetch((client) => Promise.all([client.prefetchQuery(meQuery), client.prefetchQuery(sourcesQuery)]));

// After the first load the browser keeps those in its own cache, so a navigation never asks the server for them.
// oxlint-disable-next-line react/only-export-components -- `clientLoader` is a React Router route module export
export const clientLoader = () => null;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => [{ title: pageTitle() }, { name: "description", content: m.home_title() }];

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
