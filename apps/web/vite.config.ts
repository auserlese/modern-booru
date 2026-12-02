import { reactRouter } from "@react-router/dev/vite";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite-plus";

// One .env at the repo root feeds the API and the web app.
const envDir = new URL("../..", import.meta.url).pathname;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, "");

  // The dev server renders pages too, so its loaders reach the API at the address the browser's proxy uses.
  process.env.API_INTERNAL_URL ??= env.API_PROXY_TARGET ?? "http://localhost:3000";

  return {
    envDir,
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
    ssr: {
      noExternal: ["posthog-js", "@posthog/react"],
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

        "/img": {
          target: env.IMAGOR_PROXY_TARGET ?? "http://localhost:8095",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/img/, ""),
        },
      },
    },
  };
});
