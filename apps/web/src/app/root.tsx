import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { IconContext } from "react-icons";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import { queryClient } from "@/shared/api";
import { usePreferences, usePreferencesSync } from "@/entities/account";
import { ImportLocalDialog } from "@/features/import-local";
import { ShortcutsHost } from "@/features/shortcuts";
import { baseLocale, m } from "@/shared/i18n";
import { Toaster } from "@/shared/ui/primitives/sonner";
import { TooltipProvider } from "@/shared/ui/primitives/tooltip";
import { themeBootstrapScript } from "@/shared/storage";

import "@/app/styles/global.css";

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

  // Lets end-to-end scripts wait until React owns the page, so a first click is never a native form submit.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  return null;
}

/** Every icon is decorative (its button carries the label) and 14px unless a caller says otherwise. */
const iconDefaults = { size: "14", attr: { "aria-hidden": true } };

function AppToaster() {
  const { preferences } = usePreferences();

  return <Toaster theme={preferences.theme === "light" ? "light" : "dark"} />;
}

export default function Root() {
  return (
    <StrictMode>
      <IconContext.Provider value={iconDefaults}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider delay={250}>
            <PreferencesSync />
            <ImportLocalDialog />
            <ShortcutsHost />
            <Outlet />
            <AppToaster />
          </TooltipProvider>
        </QueryClientProvider>
      </IconContext.Provider>
    </StrictMode>
  );
}
