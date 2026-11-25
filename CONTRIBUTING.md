# Contributing to Nocturne

Thanks for helping. This page is the short path from a fresh clone to a pull request. Everything about running and testing the code is in [docs/development.md](docs/development.md).

## Set up

You need Node 26.13.1 (`.nvmrc`), pnpm 12.21.0 and Docker with Compose.

```sh
pnpm install
cp .env.example .env
pnpm --filter @nocturne/web exec playwright install chromium   # once, for the browser tests
pnpm dev                                                       # Postgres, Redis, imagor, Mailpit, API, web
```

Open http://localhost:5173. You do not need an account on any image board to develop: `pnpm e2e` runs the whole app against recorded fixtures.

## Before you push

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

CI runs the same four, plus the generated API client check and a production-stack smoke test. A husky hook runs `pnpm lint` on every commit.

Two rules that bite:

- **Changed a controller or a shared schema?** Run `pnpm gen:api` and commit the diff. CI fails when `apps/api/openapi.json` or `packages/api-client` is stale.
- **Changed `apps/api/src/db/schema.ts`?** Run `pnpm --filter @nocturne/api db:generate` and commit the new SQL file.
- **Do not run `pnpm format` across the repo** in a change that is not about formatting. It rewrites many files and buries your diff. Format only the files you touched.

## Commits and pull requests

- Conventional commits (`feat(web): ...`, `fix(api): ...`, `docs: ...`). commitlint rejects anything else.
- Branch from `master`. Keep a pull request to one idea.
- Add or update a test that fails without your change. Test what a user or API client can observe, not internals.
- Fill in the pull request template. Screenshots help for any UI change.

## Where things live

| You want to change | Look in |
| --- | --- |
| A screen or component | `apps/web/src`, organised as Feature-Sliced Design. Import boundaries are enforced by lint |
| An endpoint, auth, queue | `apps/api/src` |
| How a booru is read or written | `apps/api/src/sources`, and [docs/sources.md](docs/sources.md) |
| The query language | `packages/query` |
| A UI string | `apps/web/messages/*.json`. Code is English, every visible string goes through paraglide |
| Self-hosting | `docker-compose.prod.yml`, `.env.production.example`, [docs/self-hosting.md](docs/self-hosting.md) |

Read [CONTEXT.md](CONTEXT.md) first. It defines the words the code and docs use (Source, Post, Rendition, Credential...), and using them keeps reviews short. Design decisions are recorded in [docs/adr](docs/adr). A change that reverses one should add a new record instead of editing the old one.

## Adding a Source

A Source is one adapter behind the capability interface from [ADR 0008](docs/adr/0008-source-adapters-and-capabilities.md). Start from the closest existing adapter, add recorded fixtures under `apps/api/test/fixtures`, and document what it supports in [docs/sources.md](docs/sources.md). Never commit real API keys or recordings that contain one.

## Reporting a bug or a vulnerability

Bugs and ideas go in an issue. Security problems do not: see [SECURITY.md](SECURITY.md).
