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
    resolve: { tsconfigPaths: true },
    server: {
      host: true,
      proxy: {
        // The browser only talks to its own origin; the API sees paths without the prefix.
        "/api": {
          target: env.API_PROXY_TARGET ?? "http://localhost:3000",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api/, ""),
        },
        // Renditions are signed imagor paths; the browser fetches them from our origin too (ADR 0007).
        "/img": {
          target: env.IMAGOR_PROXY_TARGET ?? "http://localhost:8095",
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/img/, ""),
        },
      },
    },
  };
});
