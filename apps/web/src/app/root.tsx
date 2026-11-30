import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import "~/app/styles/global.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useNavigation } from "react-router";

import { queryClient } from "~/shared/api";
import { usePreferences, usePreferencesSync } from "~/entities/account";
import { ImportLocalDialog } from "~/features/import-local";
import { LiveUpdates } from "~/features/live-updates";
import { ShortcutsHost } from "~/features/shortcuts";
import { TopProgress } from "~/features/top-progress";
import { baseLocale, m } from "~/shared/i18n";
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

        <title>{m.app_name()}</title>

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

export default function Root() {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delay={250}>
          <PreferencesSync />
          <NavigationProgress />
          <LiveUpdates />
          <ImportLocalDialog />
          <ShortcutsHost />
          <Outlet />
          <AppToaster />
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
