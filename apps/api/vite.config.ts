import { defineConfig } from "vite-plus";

export default defineConfig({
  oxc: {
    // Nest decorators are legacy (TC39 stage 2) decorators. Dependencies are
    // injected with explicit @Inject tokens, so no design:paramtypes is needed.
    decorator: { legacy: true },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
  pack: {
    entry: { main: "src/main.ts", migrate: "src/db/migrate.ts" },
    // CJS because Nest 11 and its ecosystem are CJS; named imports from them break under native ESM.
    format: "cjs",
    platform: "node",
    target: "node26",
    clean: true,
    sourcemap: true,
    // Workspace packages ship TypeScript source, so they are bundled in.
    deps: { alwaysBundle: [/^@nocturne\//] },
  },
});
