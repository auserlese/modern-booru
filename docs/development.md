# Developing Unibooru

Everything for working on the code. Start with [CONTRIBUTING.md](../CONTRIBUTING.md) for the workflow. To run it for real, see [self-hosting.md](self-hosting.md).

## Requirements

Node 26.13.1 (`.nvmrc`), pnpm 12.21.0, Docker with Compose. Browser tests need Chromium once:
`pnpm --filter @unibooru/web exec playwright install chromium`.

## Run it

```sh
pnpm install
cp .env.example .env     # development defaults; every variable is documented inside
pnpm dev                 # compose up (waits for healthy), then the API and the web app
```

| Service  | URL                                  | Notes                                       |
| -------- | ------------------------------------ | ------------------------------------------- |
| Web      | http://localhost:5173                | Proxies `/api/*` to the API                 |
| API      | http://localhost:3000                | `GET /health`, `/health/ready`, `GET /openapi.json` (dev) |
| Postgres | `localhost:5433`                     | user, password and db from `.env`           |
| Redis    | `localhost:6380`                     |                                             |
| imagor   | http://localhost:8095                | Storyboard sprites only; signed with `IMAGOR_SECRET` |
| S3       | http://localhost:8333                | SeaweedFS for video storyboards; keys `S3_*` in `.env`. The API also needs `ffmpeg` on the host |
| Mailpit  | http://localhost:8025 (SMTP 1025)    | Catches outgoing mail                       |

Host ports are shifted off the defaults (5433, 6380) so a local Postgres or Redis does not clash; change them in `.env`.

### Database migrations

Schema lives in `apps/api/src/db/schema.ts`. After changing it, `pnpm --filter @unibooru/api db:generate` writes the next SQL file under `apps/api/drizzle` (commit it). Apply them with `pnpm --filter @unibooru/api build && pnpm --filter @unibooru/api db:migrate`; it reads `DATABASE_URL` from `.env`, records what it ran in Drizzle's journal, and running it again is a no-op. The CI `services` job runs it on an empty Postgres.

API tests that need a real database (`src/auth/accounts.e2e.test.ts`) create a throwaway `unibooru_test_<random>` database on the compose Postgres, migrate it, and drop it afterwards. They never touch the dev database. Set `TEST_DATABASE_ADMIN_URL` to point them elsewhere.

## Developing without Danbooru

`apps/api/scripts/fake-danbooru.ts` serves the recorded fixtures (`apps/api/test/fixtures/danbooru`) and synthetic images, so the app runs with no board account. Start it with `pnpm --filter @unibooru/api exec tsx scripts/fake-danbooru.ts`, then set `DANBOORU_BASE_URL=http://127.0.0.1:8897` for the API. `node scripts/smoke-prod.mjs` uses it too, on its own compose project (`unibooru-smoke`, own Postgres and Redis volumes, other ports).

In development the API logs a loud warning at startup for any Source whose base URL is not the real site's, so a server pointed at a fake is never mistaken for the real one. `ALLOW_FAKE_UPSTREAM` lifts the rate limit for a fake upstream; leave it off against Danbooru.

`apps/web/e2e/translate.e2e.mjs` is a Playwright script that runs against a dev server: `pnpm --filter @unibooru/web e2e:translate` (set `WEB_URL` if it is not on http://localhost:5173). Install Chromium once with `pnpm --filter @unibooru/web exec playwright install chromium`.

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

Also at the root: `node scripts/gen-secrets.mjs` (fresh production secrets), `node scripts/smoke-prod.mjs` (the production stack, end to end) and `scripts/contract-check.mjs` (weekly Source drift check, run by `.github/workflows/contract.yml`).

## The generated API client

`pnpm gen:api` boots the API without needing Postgres or Redis, reads `/openapi.json` through the route, writes `apps/api/openapi.json`, and runs hey-api to write `packages/api-client/src/generated` (types and zod schemas). Both outputs are committed so a clone builds without running the API; CI runs `pnpm gen:api` and fails on any diff. Run it whenever a controller or a shared schema changes.

The web app does not use a generated HTTP client. Calls go through the wretch module in `apps/web/src/shared/api`, validated by the generated zod schemas.

## Product analytics

Browser events go through `useCapture()` from `apps/web/src/shared/analytics`, never `posthog.capture` directly. `events.ts` lists every event with its properties, so a wrong name or property is a type error.

- Names are `category:object_action`, lower snake case, present-tense verb from the list in `events.ts` (`post:favorite_add`, `search:query_submit`). What varies goes in a property, never in the name.
- Property names are snake case; booleans start with `is_` or `has_`. No free text, emails or literal search terms.
- Capture where the action succeeds, in the hook or mutation that owns it, so every caller is covered once.
- A new event is one line in `AnalyticsEvents` plus the call. PostHog stays off until `VITE_PUBLIC_POSTHOG_PROJECT_TOKEN` and `VITE_PUBLIC_POSTHOG_HOST` are set. The server reads them when it starts and writes them into an inline script on every page (`analyticsBootstrapScript`), so no image rebuild is needed. The script loads the SDK through `/ingest` on the app's own origin: nginx forwards it in production (`POSTHOG_REGION`, `us` or `eu`), and the dev server's proxy does the same.

Events and replays are pseudonymous. The app never identifies a visitor and creates no person profiles. Text, attributes and inputs are recorded, and so is media rated "g": the element that wraps a post's pixels carries `data-rating` (spread `ratingAttribute(rating)`, and pass `null` when the data has no rating), and replay blocks every one that is not "g". Passwords are masked even while revealed, because `Field` and `ValidatedInput` set `data-rr-is-password` on every password input, and email fields are masked too. Any element that names a person gets the `ph-no-capture` class, which replay blocks and autocapture skips. That covers an Account's username or email, an upstream board username and another user in /admin. Inputs where people type who they are pass `inputClassName="ph-no-capture"`. Visitors can turn replays off per browser in Settings, which stores `false` under `unibooru:session-replay`. The owner never loads PostHog, because the server leaves the script out of every page an owner requests. Other admins are recorded like everyone else. Turn on "Discard client IP data" in the PostHog project settings. GeoIP still runs, because PostHog geolocates before it discards the IP.

## Conventions

- Conventional commits, enforced by commitlint through husky.
- English in code; every UI string goes through paraglide (`apps/web/messages`).
- Nest providers are injected with explicit `@Inject(token)`; the toolchain does not emit decorator metadata.
- Internal packages ship TypeScript source; the API bundles them at build time.
