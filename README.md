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
| API      | http://localhost:3000                | `GET /health`, `/health/ready`, `GET /openapi.json` (dev) |
| Postgres | `localhost:5433`                     | user, password and db from `.env`           |
| Redis    | `localhost:6380`                     |                                             |
| imagor   | http://localhost:8095                | URLs must be signed with `IMAGOR_SECRET`    |
| Mailpit  | http://localhost:8025 (SMTP 1025)    | Catches outgoing mail                       |

Host ports are shifted off the defaults (5433, 6380) so a local Postgres or Redis does not clash; change them in `.env`.

Sign an imagor path with `node --env-file=.env scripts/imagor-sign.mjs "fit-in/200x200/<image url>"` and append the output to `http://localhost:8095/`. imagor wants url-safe base64 with the trailing `=`. To try it on a local image, add the server to `IMAGOR_ALLOWED_SOURCES` as `host.docker.internal:<port>`.

### Database migrations

Schema lives in `apps/api/src/db/schema.ts`. After changing it, `pnpm --filter @nocturne/api db:generate` writes the next SQL file under `apps/api/drizzle` (commit it). Apply them with `pnpm --filter @nocturne/api build && pnpm --filter @nocturne/api db:migrate`; it reads `DATABASE_URL` from `.env`, records what it ran in Drizzle's journal, and running it again is a no-op. The CI `services` job runs it on an empty Postgres.

API tests that need a real database (`src/auth/accounts.e2e.test.ts`) create a throwaway `nocturne_test_<random>` database on the compose Postgres, migrate it, and drop it afterwards. They never touch the dev database. Set `TEST_DATABASE_ADMIN_URL` to point them elsewhere.

## Browsing

`GET /sources`, `GET /posts?source=&q=&raw=&cursor=&limit=`, `GET /posts/:id` (`danbooru:123`), `GET /tags/:name` and `GET /tags/autocomplete` are described in `/openapi.json`. Every image URL in a Post is an imagor path signed by the API and served from our own origin (`/img`, proxied to imagor by the web dev server); nothing in the browser talks to a Source. `q` is the Query: by default the API parses it with `packages/query`, compiles it for the Source, and applies locally what the Source cannot take (Danbooru lets anonymous readers search two tags, so a third required tag, an exclusion or a `~` group is checked on the fetched Posts). Every page carries `applied`, what was asked of the Source and what was filtered here, and a page can be short or empty while `nextCursor` is set, so clients keep loading until it is null. `raw=true` sends `q` to the Source untouched, in its own syntax, with no parsing and no local filtering. Invalid terms are a typed 400 (`invalid_query`), and terms that only the Source can decide but cannot fit are a typed 422. Safe mode limits everything to ratings g and s unless the Account that asks turned it off (see Accounts). Requests to Danbooru go through a Redis token bucket (burst 10, 1 per second sustained, per Danbooru's API help) and a Redis cache (60 s for pages, 5 min for a post, 1 h for tags).

Gelbooru, e621, yande.re, Safebooru and Konachan are read the same way; what each needs (keys, User-Agent, limits) and what is unsupported is in [docs/sources.md](docs/sources.md).

### Developing without Danbooru

`apps/api/scripts/fake-danbooru.ts` serves the recorded fixtures (`apps/api/test/fixtures/danbooru`) and synthetic images. `pnpm e2e` is the one command that drives the web app against it, imagor included:

```sh
pnpm e2e                      # browse, query, media, auth, personal, in that order
pnpm e2e browse personal      # only these (apps/web/e2e/<name>.e2e.mjs)
E2E_KEEP=1 E2E_SHOTS=/some/dir pnpm e2e auth   # keep the stack running afterwards, and keep screenshots
```

It runs `docker compose up -d --wait` with `IMAGOR_ALLOWED_SOURCES` widened to the fake CDN and to the API's origin route, then starts everything itself and stops all of it when it ends, on failure and on Ctrl-C too. It needs `.env`, the compose images already pulled, and Chromium (`pnpm --filter @nocturne/web exec playwright install chromium`).

**Isolation.** The e2e stack never shares anything with `pnpm dev`. It runs on its own ports (one list, in `scripts/e2e-stack.mjs`): API 3300, web 5300, fake Danbooru 8897, fake Gelbooru 8898, so a dev stack (3000, 5173) and an e2e run coexist. It uses the compose Postgres and Redis servers but its own data: the database `nocturne_e2e` (dropped, recreated and migrated at the start of every run) and Redis db 1 (flushed at the start; db 0 is the dev one, and BullMQ's queues follow the db in the URL). `DATABASE_URL` and `REDIS_URL` are overridden for the child processes only, derived from `.env`, which is never edited. The cache and rate limit keys also carry a hash of each Source's base URL, so two upstreams could not share an entry even on one Redis. Because the e2e API is the fake's only client, the runner refuses to start when any of its four ports is already listening: it never reuses a server it did not start. With `E2E_KEEP=1` the processes stay up and are recorded in `.e2e-pids.json`; `pnpm e2e:stop` ends them (only if each is still the process that was recorded). `pnpm prove:media` uses the same ports, database and Redis db. `node scripts/smoke-prod.mjs` already runs its own compose project (`nocturne-smoke`, own Postgres and Redis volumes, other ports).

In development the API logs a loud warning at startup for any Source whose base URL is not the real site's, so a server pointed at a fake is never mistaken for the real one.

The fake CDN host must resolve for imagor (in Docker) and for the API (on the host). `host.docker.internal` only resolves inside containers on Linux, so the script uses the Docker bridge gateway (`docker network inspect bridge`, usually `172.17.0.1`) as the CDN host. If compose reports a container name conflict from an old run, remove that one stopped container (`docker rm <name>`), never the volumes. Each script can also run alone against a stack you started yourself (set `E2E_BASE_URL`, and `E2E_FAKE_DANBOORU` for follows and writeback): `pnpm --filter @nocturne/web e2e:query`, `e2e:auth`, `e2e:media`, or `node e2e/<name>.e2e.mjs` in `apps/web`. `UPSTREAM_RATE_SCALE` lifts the rate limit for a fake upstream; leave it at 1 against Danbooru. Set `E2E_SHOTS=<dir>` to keep screenshots.

## Accounts and Preferences

Better Auth (ADR 0004) runs inside the API, mounted at `/auth/*` (so `/api/auth/*` from the browser) with the Drizzle adapter, the username plugin, email verification and password reset. Those routes are Better Auth's own and are not in our OpenAPI document; `GET /me`, `GET|PUT /preferences` and `POST /preferences/safe-mode/disable` are.

- Sign up needs username, email, password and the 18+ confirmation (the API refuses a sign-up without it). The account cannot log in until the emailed link is opened, which also signs the person in. Log in works by username or email; recovery mails a one-hour link and a reset revokes the other sessions.
- Mail goes through nodemailer to `SMTP_URL`. In development that is Mailpit (http://localhost:8025). Production only needs a real SMTP URL and `MAIL_FROM`.
- Passwords are hashed with Argon2id (Node's `crypto.argon2`: 19 MiB, 2 passes, 1 lane, parameters stored in each hash), replacing Better Auth's scrypt default through its `password.hash` and `password.verify` options.
- The session cookie is httpOnly and `SameSite=Lax`, and `Secure` whenever `AUTH_PUBLIC_URL` is https. Lax (not Strict) is deliberate: the emailed verification and reset links are cross-site navigations that must arrive with, or set, the cookie. CSRF: Better Auth checks the `Origin` header of every cookie-carrying write against its trusted origins (`AUTH_PUBLIC_URL` and `CORS_ORIGINS`), and our JSON API is not readable cross-origin without CORS; the tests pin that a forged origin is refused (Better Auth turns that check off when `NODE_ENV=test`, so `disableCSRFCheck` and `disableOriginCheck` are set to false explicitly). Better Auth rate limits sign-in, sign-up and recovery per client IP (`AUTH_RATE_LIMIT`, `AUTH_IP_HEADER`); `@UserRateLimit` limits a route per Account (Preferences saves, 60 a minute).
- Safe mode is decided on the server from the Account's Preferences (`SafeModePolicy`). Anonymous requests, and any request whose cookie does not name an Account, are always safe; nothing the browser sends can change that. A plain `PUT /preferences` can turn Safe mode on but never off; only `POST /preferences/safe-mode/disable` with `{ "confirmAdult": true }` from an Account that confirmed adulthood at sign-up can. `SAFE_MODE_LOCKED=true` forces it on for everyone.
- Preferences (theme, density 1 to 10, Safe mode, blacklist mode, translation notes, visited marks, hover peek) are one global row per Account. Anonymous visitors keep theirs in `localStorage` (`nocturne:preferences`, through `shared/storage`); on the first login of an Account with nothing saved they are imported once (Safe mode stays on). A logged-in browser also mirrors the Account's copy there, because the inline script in `<head>` reads it to put the theme class on the root element before the first paint.

`pnpm --filter @nocturne/web e2e:auth` drives all of this in a real browser against the running stack (Postgres, Mailpit, the API and the web server): sign up, the verification link read from Mailpit's HTTP API, both log in forms, recovery, Preferences across two browsers, Safe mode, the anonymous import, and the first-paint theme with every script blocked. `pnpm e2e` starts the API with `AUTH_RATE_LIMIT=false`; against a stack you started yourself, set it, or repeated runs hit the sign-up limit.

## Credentials and write-back

A reader may give a Source their own API key. Two places keep it (ADR 0005): **this session** (Redis behind an httpOnly cookie, gone after `CREDENTIAL_TTL_SECONDS` without use) or **this account** (encrypted in Postgres, for logged-in Accounts). The web app's Settings, Sources tab offers both ("Remember on this account" or not) and a "Forget" action.

- `CREDENTIAL_MASTER_KEY` is a base64 32 byte key (`openssl rand -base64 32`). It is required for the account choice; without it `POST /credentials/:source` with `save: true` answers `saving_unavailable` and the web app hides the option. Keys are sealed with AES-256-GCM, with the Account and Source bound in as authenticated data, so a row copied to another Account does not open. Only the request or job that signs an upstream call decrypts a key, in memory; it is never returned, logged or put in a job.
- Which key a request uses: the session key, then the Account's saved key, then the server's own key from the environment (reads only), then none. A write (Favorite, Vote, comment) never uses the server's key, so it cannot land on the operator's Source account.
- Rotating the master key: set the new key as `CREDENTIAL_MASTER_KEY` with `CREDENTIAL_MASTER_KEY_VERSION` raised by one, list the old one in `CREDENTIAL_PREVIOUS_KEYS` (`1:<old base64>`), restart, then run `pnpm --filter @nocturne/api build && pnpm --filter @nocturne/api credentials:rotate`. It re-seals every row on an older version and can be run again; drop the old key from `CREDENTIAL_PREVIOUS_KEYS` once it reports nothing left.
- Deleting an Account deletes its saved keys and its Favorite and Vote records (foreign keys cascade); `DELETE /credentials/:source` forgets one key.

Favorites (the Favorites Collection) and Votes are saved locally first, then pushed to the Source by a BullMQ queue on Redis (ADR 0008). Each carries a sync state, `synced`, `pending`, `failed`, `unsupported` or `needs_credentials`, shown in the UI as a small "not synced" marker with a reason and a retry. A job carries only ids and resolves the key when it runs; it pushes what the Account wants at that moment, so a repeat or a late job changes nothing. Retries use exponential backoff (`WRITEBACK_BACKOFF_MS`, doubled each time) up to `WRITEBACK_MAX_ATTEMPTS`; a refused key or a refusal by the Source fails at once. Failed jobs stay in the queue's failed set for a week as the dead letter, and `POST /posts/:id/sync/retry` queues them again. Adding a saved key sends everything that waited for one. Comments are not queued: they go straight to the Source and its answer reaches the form. `docs/sources.md` lists what each Source supports.

The queue worker runs inside the API process by default. To run it apart, set `WRITEBACK_WORKER=false` on the API and start `pnpm --filter @nocturne/api build && pnpm --filter @nocturne/api worker` (the same environment; it never listens on a port). Several workers may run at once.

## Media

Images are imagor Renditions behind URLs the API signs (ADR 0007). A Post carries `renditions.thumb` (grid, 720 px cap), `display` (detail, 1280 and 1920 px caps, never upscaled), `displayAvif` (the same stills as AVIF, images only), `poster` (a still for gifs and videos) and `placeholder` (24 px, blurred by the web app while the real image loads). A still is cut with `max_frames(1)`; a gif's `display` keeps its frames (WebP carries the animation) up to `IMAGOR_MAX_ANIMATION_FRAMES` (default 300, imagor's `VIPS_MAX_ANIMATION_FRAMES`). The grid shows stills only; the detail view animates a gif, unless the system asks for reduced motion, and a button flips it.

Videos are not imagor's. `GET /media/video/:id` (`danbooru:123`) streams the original from the Source CDN with `Range` (206 with `Content-Range`, 416 with `bytes */size`, `HEAD`, `Accept-Ranges`). The upstream URL comes from the adapter by PostId, never from the client, and only hosts in the Source's allowlist (`apps/api/src/media/policy.ts`) are fetched. Closing the connection cancels the upstream download.

If a Source's CDN refuses imagor (referrer or user-agent checks), switch that Source to the origin route with config only: `MEDIA_ORIGIN_SOURCES=danbooru`. imagor then loads `MEDIA_ORIGIN_BASE_URL/<source>/<signature>/<base64url upstream URL>` from `GET /media/origin/...` on the API, which checks the HMAC (made with `IMAGOR_SECRET`, over the Source and the exact upstream URL), then fetches that URL with the Source's headers. Without a valid signature it answers 403 and fetches nothing, so it is not an open proxy; still keep the port off the public internet. `MEDIA_ORIGIN_BASE_URL` must be a host imagor may load from (`host.docker.internal:3000` is in `IMAGOR_ALLOWED_SOURCES` by default). `pnpm --filter @nocturne/web e2e:media` drives the video, gif and badge flows in a real browser. `pnpm prove:media` (`scripts/prove-media.mjs`) proves the origin route against the real imagor container and the fake Danbooru: renditions come back 200 through the signed route, a gif's animated rendition keeps every frame and its still has one, and unsigned or tampered URLs are refused. It recreates the `imagor` service with an env override and again with the default env afterwards, and never touches volumes.

## Self-hosting

A production stack is eight containers from `docker-compose.prod.yml`: nginx serving the app and proxying `/api` and `/img` on **one origin**, the API, a one-shot migration, Postgres, Redis and imagor. Only the web port is published (on `127.0.0.1` by default); put a TLS reverse proxy in front. Everything about the stack is in [docs/deploy.md](docs/deploy.md); this is the short path.

**Prerequisites.** A Linux host with Docker Compose v2.24+ and 2 GB of RAM, a domain name that points at it, a TLS reverse proxy (Caddy below), an SMTP account for the verification and recovery mail, and Node 26 on the machine that runs `scripts/gen-secrets.mjs` (or use any generator, the values are plain random strings).

```sh
git clone <this repository> nocturne && cd nocturne
cp .env.production.example .env.production
node scripts/gen-secrets.mjs               # prints POSTGRES_PASSWORD, AUTH_SECRET, IMAGOR_SECRET, CREDENTIAL_MASTER_KEY; paste them in
$EDITOR .env.production                    # AUTH_PUBLIC_URL, SMTP_URL, MAIL_FROM
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

That last line is the one command: it builds the two images, starts Postgres and Redis, runs the migrations, then the API, imagor and the web container, and returns when every healthcheck passes. Open the `AUTH_PUBLIC_URL` host (without `/api`).

**Checklist, all required.** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `IMAGOR_SECRET`, `CREDENTIAL_MASTER_KEY` (generated, never the development values), `AUTH_PUBLIC_URL` (https, the address people use, plus `/api`), `SMTP_URL` and `MAIL_FROM`. Optional: server-level read keys per Source (`GELBOORU_USER_ID` and `GELBOORU_API_KEY`, `E621_*`, `YANDERE_*`, `KONACHAN_*`), `SAUCENAO_API_KEY`, `UPSTREAM_USER_AGENT`, `SAFE_MODE_LOCKED`. Compose refuses to start with a required value missing, and the API refuses to boot with a development default, a non-https `AUTH_PUBLIC_URL` or a leftover test switch, naming each problem.

**TLS and a reverse proxy.** The web container speaks plain http on `WEB_PORT` (8080). Terminate TLS in front of it and forward the original `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`. Caddy does that by itself and gets the certificate:

```caddyfile
booru.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8080
}
```

With nginx on the host (certificates from certbot or your own):

```nginx
server {
    listen 443 ssl http2;
    server_name booru.example.com;
    ssl_certificate     /etc/letsencrypt/live/booru.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/booru.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;          # video seeking and downloads stream through
        proxy_read_timeout 300s;
    }
}
server { listen 80; server_name booru.example.com; return 301 https://$host$request_uri; }
```

The host proxy reaches the container through Docker's bridge, inside the default `TRUSTED_PROXY_CIDR`; a proxy anywhere else needs that variable set to its address, or all visitors share one rate limit. Never publish the web port to the internet over plain http (`WEB_BIND=0.0.0.0` only behind a firewall that does the same job).

**Upgrades.** `git pull`, then the same `up -d --build --wait`. The `migrate` service applies new migrations before the API restarts. Back up first when a release adds migrations.

**Backups.** Postgres is the only state that matters: `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > nocturne.dump`. Keep `CREDENTIAL_MASTER_KEY` safe, apart from the dump, because without it saved Source keys cannot be opened. Redis and the imagor result cache are rebuildable. The cache (`imagor-result`) expires after `IMAGOR_RESULT_MAX_AGE_HOURS` (30 days) and a sidecar deletes the aged files daily; imagor has no size cap, so size the disk for a month of browsing.

**Rotating `CREDENTIAL_MASTER_KEY`** is the procedure in [Credentials and write-back](#credentials-and-write-back), run in the containers: put the new key in, raise the version, list the old one in `CREDENTIAL_PREVIOUS_KEYS`, `up -d`, then `docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps api node dist/rotate-credentials.cjs`, and drop the old key when it reports nothing left.

**SMTP.** Any server: `smtps://user:password@host:465` or `smtp://user:password@host:587`, special characters URL-encoded. `MAIL_FROM` has to be an address your provider lets you send as. Without working mail nobody can verify an account.

**Resources.** Container limits are set in the compose file: about 3 GB in total if everything peaks at once, and 2 GB of RAM with 2 cores is plenty for a household. imagor is the busy part; animated gifs are its memory spike (`IMAGOR_MAX_ANIMATION_FRAMES`).

**Troubleshooting.** Missing variable: compose names it. API exits at boot: `docker compose ... logs api` lists each invalid setting. No mail or a wrong link: `AUTH_PUBLIC_URL`, `SMTP_URL`. "Origin not allowed" on login: the address in the browser differs from `AUTH_PUBLIC_URL`. More in [docs/deploy.md](docs/deploy.md#troubleshooting).

`node scripts/smoke-prod.mjs` proves all of it on this machine: it builds the images, starts the stack as a separate project behind a throwaway TLS terminator with a fake upstream and Mailpit, and drives sign-up to favorites to video ranges. CI runs it on every push.

## Scripts (repo root)

| Command          | Does                                                                  |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm dev`       | Compose services, then API and web in watch mode                      |
| `pnpm lint`      | oxlint, type-aware, including the FSD import boundaries               |
| `pnpm typecheck` | `tsc` in every package                                                |
| `pnpm test`      | Vitest in every package, plus the web browser tests                   |
| `pnpm build`     | Typecheck and build every package                                     |
| `pnpm gen:api`   | Dump the OpenAPI document from the API, then regenerate `packages/api-client` |
| `pnpm e2e`       | Browser e2e scripts against the real stack on the fake Danbooru (own ports, database and Redis db) |
| `pnpm e2e:stop`  | Stop what an `E2E_KEEP=1` run left running                            |
| `pnpm format`    | oxfmt                                                                 |

Also at the root: `node scripts/gen-secrets.mjs` (fresh production secrets), `node scripts/smoke-prod.mjs` (the production stack, end to end) and `scripts/contract-check.mjs` (weekly Source drift check, run by `.github/workflows/contract.yml`; not part of `pnpm e2e`).

## The generated API client

`pnpm gen:api` boots the API without needing Postgres or Redis, reads `/openapi.json` through the route, writes `apps/api/openapi.json`, and runs hey-api to write `packages/api-client/src/generated` (types and zod schemas). Both outputs are committed so a clone builds without running the API; CI runs `pnpm gen:api` and fails on any diff. Run it whenever a controller or a shared schema changes.

The web app does not use a generated HTTP client. Calls go through the wretch module in `apps/web/src/shared/api`, validated by the generated zod schemas.

## Conventions

- Conventional commits, enforced by commitlint through husky.
- English in code; every UI string goes through paraglide (`apps/web/messages`).
- Nest providers are injected with explicit `@Inject(token)`; the toolchain does not emit decorator metadata.
- Internal packages ship TypeScript source; the API bundles them at build time.
