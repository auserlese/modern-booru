# pnpm monorepo with vite-plus

One repo: `apps/web`, `apps/api`, `packages/schemas` (shared zod), `packages/query` (Query parser/compiler), `packages/api-client` (generated). pnpm workspaces plus vite-plus for build, test and lint tasks; no Turborepo or Nx until build times hurt. Conventional commits via commitlint.

## Notes from implementation
The API production image is built with `pnpm deploy --legacy` so it carries production dependencies only. `scripts/e2e.mjs` runs every Playwright script on a stack it starts and stops itself (`pnpm e2e`).
