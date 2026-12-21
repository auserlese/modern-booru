import { reactRouter } from "@react-router/dev/vite";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite-plus";

import pkg from "./package.json" with { type: "json" };

// One .env at the repo root feeds the API and the web app.
const envDir = new URL("../..", import.meta.url).pathname;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, "");

  // The dev server renders pages too, so its loaders reach the API at the address the browser's proxy uses.
  process.env.API_INTERNAL_URL ??= env.API_PROXY_TARGET ?? "http://localhost:3000";

  // The browser sends analytics to /ingest on its own origin, which nginx forwards in production.
  const configuredPosthogHost = env.VITE_PUBLIC_POSTHOG_HOST?.trim();
  const posthogHost =
    configuredPosthogHost === undefined || configuredPosthogHost === ""
      ? "https://us.i.posthog.com"
      : configuredPosthogHost;
  const posthogAssetsHost = posthogHost.replace(".i.posthog.com", "-assets.i.posthog.com");

  // The build the visitor runs, sent with every analytics event: the commit Coolify builds from, else the package version.
  const appVersion = process.env.SOURCE_COMMIT?.slice(0, 7) ?? pkg.version;

  return {
    envDir,
    define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion) },
    plugins: [
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/shared/i18n/paraglide",
        emitTsDeclarations: true,
        strategy: ["localStorage", "preferredLanguage", "baseLocale"],
      }),
      reactRouter(),
      tailwindcss(),
      babel({ presets: [reactCompilerPreset()] }),
    ],
    resolve: {
      tsconfigPaths: true,
    },
    build: {
      // A small font would be inlined as a data: URI, which the production `font-src 'self'` refuses.
      assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined),
    },
    server: {
      host: true,
      proxy: {
        "/api": {
          target: env.API_PROXY_TARGET ?? "http://localhost:3000",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api/, ""),
        },

        "/ingest/static": {
          target: posthogAssetsHost,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/ingest/, ""),
        },

        "/ingest": {
          target: posthogHost,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/ingest/, ""),
        },

        "/img": {
          target: env.IMAGOR_PROXY_TARGET ?? "http://localhost:8095",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/img/, ""),
        },
      },
    },
  };
});
