import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

import { queryClient } from "@/shared/api";
import { baseLocale, m } from "@/shared/i18n";

import "@/app/styles/global.css";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={baseLocale}
      className="theme-dark"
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

export default function Root() {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    </StrictMode>
  );
}
