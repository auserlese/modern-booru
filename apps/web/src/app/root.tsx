import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import { queryClient } from "@/shared/api";
import { usePreferencesSync } from "@/entities/account";
import { ImportLocalDialog } from "@/features/import-local";
import { ShortcutsHost } from "@/features/shortcuts";
import { baseLocale, m } from "@/shared/i18n";
import { ToastProvider } from "@/shared/ui/components/Toaster";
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

export default function Root() {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <PreferencesSync />
          <ImportLocalDialog />
          <ShortcutsHost />
          <Outlet />
        </ToastProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
