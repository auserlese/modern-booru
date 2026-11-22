import { defineConfig } from "@hey-api/openapi-ts";

// Types and zod schemas only: calls go through the wretch client in apps/web (ADR 0002),
// never through a generated HTTP client. hey-api needs the TypeScript 5 compiler API,
// which is why this package pins typescript 5.9 while the rest of the repo is on 7.
export default defineConfig({
  input: "../../apps/api/openapi.json",
  output: { path: "src/generated", clean: true },
  plugins: ["@hey-api/typescript", { name: "zod", compatibilityVersion: 4 }],
});
