# Nocturne

A booru browser: one interface over several image-board Sources, through one backend. Vocabulary in [CONTEXT.md](CONTEXT.md), decisions in [docs/adr](docs/adr).

## Layout

| Path                   | What                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `apps/web`             | React 19 SPA (React Router, Tailwind v4, TanStack Query, wretch), Feature-Sliced Design |
| `apps/api`             | NestJS on Fastify, nestjs-zod, OpenAPI, Drizzle (Postgres), Redis                   |
| `packages/schemas`     | Shared zod schemas (the `/health` response is the first)                            |
| `packages/query`       | Query language parser and compiler (placeholder)                                    |
| `packages/api-client`  | Types and zod schemas generated from the API's OpenAPI document                     |

## Requirements

Node 26.13.1 (`.nvmrc`), pnpm 12.21.0, Docker with Compose. Browser tests need Chromium once:
`pnpm --filter @nocturne/web exec playwright install chromium`.

## Run it

```sh
pnpm install
cp .env.example .env     # development defaults; every variable is documented inside
pnpm dev                 # compose up (waits for healthy), then the API and the web app
```

| Service  | URL                                  | Notes                                       |
| -------- | ------------------------------------ | ------------------------------------------- |
| Web      | http://localhost:5173                | Proxies `/api/*` to the API                 |
| API      | http://localhost:3000                | `GET /health`, `GET /openapi.json`          |
| Postgres | `localhost:5433`                     | user, password and db from `.env`           |
| Redis    | `localhost:6380`                     |                                             |
| imagor   | http://localhost:8095                | URLs must be signed with `IMAGOR_SECRET`    |
| Mailpit  | http://localhost:8025 (SMTP 1025)    | Catches outgoing mail                       |

Host ports are shifted off the defaults (5433, 6380) so a local Postgres or Redis does not clash; change them in `.env`.

Sign an imagor path with `node --env-file=.env scripts/imagor-sign.mjs "fit-in/200x200/<image url>"` and append the output to `http://localhost:8095/`. imagor wants url-safe base64 with the trailing `=`. To try it on a local image, add the server to `IMAGOR_ALLOWED_SOURCES` as `host.docker.internal:<port>`.

Apply the (currently empty) database migrations with `pnpm --filter @nocturne/api build && pnpm --filter @nocturne/api db:migrate`.

## Scripts (repo root)

| Command          | Does                                                                  |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm dev`       | Compose services, then API and web in watch mode                      |
| `pnpm lint`      | oxlint, type-aware, including the FSD import boundaries               |
| `pnpm typecheck` | `tsc` in every package                                                |
| `pnpm test`      | Vitest in every package, plus the web browser tests                   |
| `pnpm build`     | Typecheck and build every package                                     |
| `pnpm gen:api`   | Dump the OpenAPI document from the API, then regenerate `packages/api-client` |
| `pnpm format`    | oxfmt                                                                 |

## The generated API client

`pnpm gen:api` boots the API without needing Postgres or Redis, reads `/openapi.json` through the route, writes `apps/api/openapi.json`, and runs hey-api to write `packages/api-client/src/generated` (types and zod schemas). Both outputs are committed so a clone builds without running the API; CI runs `pnpm gen:api` and fails on any diff. Run it whenever a controller or a shared schema changes.

The web app does not use a generated HTTP client. Calls go through the wretch module in `apps/web/src/shared/api`, validated by the generated zod schemas.

## Conventions

- Conventional commits, enforced by commitlint through husky.
- English in code; every UI string goes through paraglide (`apps/web/messages`).
- Nest providers are injected with explicit `@Inject(token)`; the toolchain does not emit decorator metadata.
- Internal packages ship TypeScript source; the API bundles them at build time.
