import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { playwright } from "@vitest/browser-playwright";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

// Browser-mode tests for the UI layers. Kept apart from vite.config.ts so
// `vp test` (node unit tests) stays fast and never launches a browser.
export default defineConfig({
  plugins: [
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/shared/i18n/paraglide",
      strategy: ["localStorage", "preferredLanguage", "baseLocale"],
    }),
    tailwindcss(),
  ],
  resolve: { tsconfigPaths: true },
  // Pre-bundle what the UI imports so Vite never re-optimizes (and reloads the
  // page, duplicating React) in the middle of a run.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react/jsx-dev-runtime",
      "vitest-browser-react",
      "class-variance-authority",
      "@base-ui/react/button",
      "@tanstack/react-query",
      "wretch",
      "wretch/addons/abort",
      "wretch/addons/queryString",
      "zod",
    ],
  },
  test: {
    include: ["src/**/*.browser.tsx"],
    setupFiles: ["vitest.browser.setup.ts"],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
