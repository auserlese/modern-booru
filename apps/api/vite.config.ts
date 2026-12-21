import { defineConfig } from "vite-plus";

export default defineConfig({
  oxc: {
    // Nest decorators are legacy (TC39 stage 2) decorators. Metadata is emitted so nestjs-zod can see the
    // DTO class on @Query/@Body/@Param (validation and OpenAPI both depend on it). Providers are still injected
    // with explicit @Inject tokens. Anything that must see metadata has to run through this toolchain, not tsx.
    decorator: { legacy: true, emitDecoratorMetadata: true },
  },
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    // The queue tests poll a real Redis for up to 8s (their `until` helpers); the default 5s cuts them short under load.
    testTimeout: 10_000,
  },
  pack: {
    entry: {
      main: "src/main.ts",
      migrate: "src/db/migrate.ts",
      worker: "src/worker.ts",
      "rotate-credentials": "src/credentials/rotate.ts",
      "dump-openapi": "scripts/dump-openapi.ts",
    },
    // CJS because Nest 11 and its ecosystem are CJS; named imports from them break under native ESM.
    format: "cjs",
    platform: "node",
    target: "node26",
    clean: true,
    sourcemap: true,
    // Workspace packages ship TypeScript source, so they are bundled in.
    deps: { alwaysBundle: [/^@unibooru\//] },
  },
});
