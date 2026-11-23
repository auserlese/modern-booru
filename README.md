# Nocturne

A booru browser: one interface over several image-board Sources, through one backend. Vocabulary in [CONTEXT.md](CONTEXT.md), decisions in [docs/adr](docs/adr).

## Layout

| Path                   | What                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `apps/web`             | React 19 SPA (React Router, Tailwind v4, TanStack Query, wretch), Feature-Sliced Design |
| `apps/api`             | NestJS on Fastify, nestjs-zod, OpenAPI, Drizzle (Postgres), Redis                   |
| `packages/schemas`     | Shared zod schemas: Post, Tag, Capability, Page, composite `PostId`, typed API errors |
| `packages/query`       | Query language: parser, serializer, per-Source compiler, local filter (see its README) |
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

## Browsing

`GET /sources`, `GET /posts?source=&q=&raw=&cursor=&limit=`, `GET /posts/:id` (`danbooru:123`), `GET /tags/:name` and `GET /tags/autocomplete` are described in `/openapi.json`. Every image URL in a Post is an imagor path signed by the API and served from our own origin (`/img`, proxied to imagor by the web dev server); nothing in the browser talks to a Source. `q` is the Query: by default the API parses it with `packages/query`, compiles it for the Source, and applies locally what the Source cannot take (Danbooru lets anonymous readers search two tags, so a third required tag, an exclusion or a `~` group is checked on the fetched Posts). Every page carries `applied`, what was asked of the Source and what was filtered here, and a page can be short or empty while `nextCursor` is set, so clients keep loading until it is null. `raw=true` sends `q` to the Source untouched, in its own syntax, with no parsing and no local filtering. Invalid terms are a typed 400 (`invalid_query`), and terms that only the Source can decide but cannot fit are a typed 422. Safe mode (`SAFE_MODE_ENFORCED`, default on) limits everything to ratings g and s until Accounts can turn it off. Requests to Danbooru go through a Redis token bucket (burst 10, 1 per second sustained, per Danbooru's API help) and a Redis cache (60 s for pages, 5 min for a post, 1 h for tags).

### Developing without Danbooru

`apps/api/scripts/fake-danbooru.ts` serves the recorded fixtures (`apps/api/test/fixtures/danbooru`) and synthetic images. To drive the web app against it, including imagor:

```sh
cd apps/api
FAKE_EXTRA_POSTS=90 FAKE_CDN_ORIGIN=http://host.docker.internal:8897 pnpm exec tsx scripts/fake-danbooru.ts &
cd ../.. && IMAGOR_ALLOWED_SOURCES="*.donmai.us,host.docker.internal:8897" docker compose up -d imagor
UPSTREAM_RATE_SCALE=100 DANBOORU_BASE_URL=http://127.0.0.1:8897 pnpm dev   # then: pnpm --filter @nocturne/web e2e
```

`pnpm --filter @nocturne/web e2e` is a Playwright run against the running stack (grid paging, detail, Back restoring scroll, hover card, search, and that every browser request stays on our origin). `pnpm --filter @nocturne/web e2e:query` runs only the search flow (chips, autocomplete, URL restore, Back and Forward, raw mode). `UPSTREAM_RATE_SCALE` lifts the rate limit for a fake upstream; leave it at 1 against Danbooru. Set `E2E_SHOTS=<dir>` to keep screenshots.

## Media

Images are imagor Renditions behind URLs the API signs (ADR 0007). A Post carries `renditions.thumb` (grid, 720 px cap), `display` (detail, 1280 and 1920 px caps, never upscaled), `displayAvif` (the same stills as AVIF, images only), `poster` (a still for gifs and videos) and `placeholder` (24 px, blurred by the web app while the real image loads). A still is cut with `max_frames(1)`; a gif's `display` keeps its frames (WebP carries the animation) up to `IMAGOR_MAX_ANIMATION_FRAMES` (default 300, imagor's `VIPS_MAX_ANIMATION_FRAMES`). The grid shows stills only; the detail view animates a gif, unless the system asks for reduced motion, and a button flips it.

Videos are not imagor's. `GET /media/video/:id` (`danbooru:123`) streams the original from the Source CDN with `Range` (206 with `Content-Range`, 416 with `bytes */size`, `HEAD`, `Accept-Ranges`). The upstream URL comes from the adapter by PostId, never from the client, and only hosts in the Source's allowlist (`apps/api/src/media/policy.ts`) are fetched. Closing the connection cancels the upstream download.

If a Source's CDN refuses imagor (referrer or user-agent checks), switch that Source to the origin route with config only: `MEDIA_ORIGIN_SOURCES=danbooru`. imagor then loads `MEDIA_ORIGIN_BASE_URL/<source>/<signature>/<base64url upstream URL>` from `GET /media/origin/...` on the API, which checks the HMAC (made with `IMAGOR_SECRET`, over the Source and the exact upstream URL), then fetches that URL with the Source's headers. Without a valid signature it answers 403 and fetches nothing, so it is not an open proxy; still keep the port off the public internet. `MEDIA_ORIGIN_BASE_URL` must be a host imagor may load from (`host.docker.internal:3000` is in `IMAGOR_ALLOWED_SOURCES` by default). `pnpm --filter @nocturne/web e2e:media` drives the video, gif and badge flows in a real browser.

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
