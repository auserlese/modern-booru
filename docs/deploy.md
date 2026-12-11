# Deploying Unibooru

Details behind the [self-hosting guide](self-hosting.md). Decisions live in the ADRs; this file is operations.

## What runs

`docker-compose.prod.yml` starts, from two images built out of this repository:

| Service | Image | Network | Role |
| --- | --- | --- | --- |
| `web` | `unibooru-web` (nginx, unprivileged, port 8080) | edge | The only published port. Serves `/assets`, proxies `/api` and `/img`, and sends every page to `ssr` |
| `ssr` | `unibooru-ssr` (Node, user `node`, port 3000) | edge | Renders the pages on the server (ADR 0016). Not published. Reaches the API at `API_INTERNAL_URL` (`http://api:3000`) with the visitor's cookie |
| `api` | `unibooru-api` (Node, user `node`) | edge, data | NestJS API. Runs the write-back and Follow workers in-process by default |
| `migrate` | `unibooru-api` | data | One-shot: applies the SQL migrations bundled in the image, then exits. `api` waits for it |
| `worker` | `unibooru-api` | edge, data | Optional (`--profile worker`): the workers alone |
| `postgres` | `postgres:17-alpine` | data | Accounts, Collections, saved Credentials, Follows |
| `redis` | `redis:7.4-alpine` | data | Cache, rate limits, ephemeral Credentials, the write-back queue (AOF on) |
| `imagor` | `shumc/imagor` | edge | Storyboard sprites only (ADR 0015, ADR 0017), from the S3 store, signed URLs only. Source media does not pass through it |
| `imagor-init`, `imagor-prune` | imagor, alpine | edge | chown of the result volume; removal of aged sprite results every six hours |
| `s3` | `chrislusf/seaweedfs` | storage | Object store for the video storyboard sprites (ADR 0015), volume `s3-data`. No published port |

`data` is an `internal` network: Postgres and Redis have no route out and nothing outside can reach them. `storage` is the same for `s3`: only `api`, `worker` and `imagor` are on it, never `web` or the host. `web`, `ssr`, `api` and `imagor` share `edge`; only the API reaches the Sources (their media loads in the visitor's browser, from each Source's CDN, ADR 0017).

## One origin

The browser only ever talks to the web container, so cookies are first-party and no CORS is involved.

| Path | Goes to | Notes |
| --- | --- | --- |
| `/` | `ssr:3000`, any route that is not listed below | The server sets `Cache-Control: private, no-cache` and the page's own CSP; nginx relays both and does not buffer, so the page streams |
| `/assets/*`, `/favicon.svg` | static files in the web container | `/assets/*` is immutable for a year |
| `/api/*` | `api:3000`, prefix removed | `Cache-Control: no-store`. Better Auth is `/api/auth/*` (there is no separate `/auth`) |
| `/api/media/relay/*` (Gelbooru's files), `/api/posts/:id/download` | `api:3000` | `proxy_buffering off`, `Range` and `HEAD` passed through, 5 minute timeouts. The API's own `Cache-Control: private` is relayed as it is; nginx adds no public cache header and no CSP |
| `/api/events` | `api:3000` | Server-sent events for live updates: `proxy_buffering off`, no caching, a 5 minute read timeout over the API's 25 second heartbeat |
| `/img/*` | `imagor:8000`, prefix removed | Storyboard sprites only. The signature is the authorization; imagor's own cache headers stay |
| `/healthz` | nginx | For the container healthcheck. The API's own are `/api/health/live` (container healthcheck, no dependencies) and `/api/health/ready` (503 when Postgres, Redis, imagor or a queue is down) |
| `/api/metrics` | nothing | nginx answers 404. Prometheus scrapes `api:3000/metrics` on the compose network with `METRICS_TOKEN` (see docs/api-platform.md) |

`AUTH_PUBLIC_URL` is that origin plus `/api` (`https://booru.example.com/api`). Emails link there; the API derives the Secure flag and cookie path from it.

Security headers on every page: a strict CSP in the form of https://web.dev/articles/strict-csp: `default-src 'none'` and `script-src 'nonce-…' 'strict-dynamic'` with a fresh nonce per response, carried by every inline script (the router's, and the theme script applied before first paint). `'strict-dynamic'` lets those scripts load the modules they import, so no script origin is listed; `https:` and `'unsafe-inline'` are only the fallback for browsers that ignore it. `base-uri` is `'none'`. The `ssr` container builds the header, because a nonce cannot be written into a static nginx file; nginx adds the rest: `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` with every sensor denied, `X-Frame-Options: DENY` with `frame-ancestors 'none'`, `Cross-Origin-Resource-Policy: same-origin`, and HSTS when the request arrived as https (`X-Forwarded-Proto`). Images and media are allowed from `'self'`, `data:`, `blob:` and the media hosts of every Source whose CDN serves browsers (`sourceMedia` in `packages/schemas/src/source.ts`, e.g. `https://*.donmai.us`); Gelbooru's come from `'self'` through the relay. A new Source host is added in that table and nowhere else. If you serve sprites from another host (`IMAGOR_PUBLIC_BASE_URL` as an absolute URL), edit `apps/web/src/app/csp.server.ts` to allow it. `style-src` is `'self'` plus `style-src-attr 'unsafe-inline'`: the server writes the grid's tile offsets as style attributes, which `style-src` alone would block, while `<style>` elements and stylesheets still have to come from this origin. `scripts/csp-check.mjs`, run by `scripts/smoke-prod.mjs`, loads the built app in a browser and fails on any violation, console error or blocked request. Do not add a third-party library that injects `<style>` without extending the policy deliberately.

Compression is gzip. The stock nginx image has no Brotli module; let your outer proxy (Caddy does it by default) compress with Brotli if you want it.

### The client address

Rate limits (Better Auth sign-in and sign-up, `POST /credentials`) key on the address in `X-Forwarded-For`. nginx overwrites that header with the real client address and never forwards a client-supplied one. When another proxy sits in front, nginx only believes its `X-Forwarded-For` if the proxy's address is inside `TRUSTED_PROXY_CIDR` (default `172.16.0.0/12`, Docker's range, which covers a host proxy reaching the published port and a proxy container on a Docker network). A proxy elsewhere: set the CIDR to it, or every visitor shares one address and one rate limit.

## Configuration

`.env.production` (from `.env.production.example`) feeds compose's `${...}` substitution and the api, migrate and worker containers.

| Variable | Required | Notes |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | yes | Hex from `scripts/gen-secrets.mjs`. Goes into a connection URL, so keep it URL-safe |
| `AUTH_SECRET` | yes | Signs Better Auth tokens. At least 32 characters |
| `IMAGOR_SECRET` | yes | Signs every storyboard sprite URL. imagor and the API must share it |
| `CREDENTIAL_MASTER_KEY` | yes | Base64, 32 bytes. Seals saved Source keys. Back it up with the database |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | yes | From `scripts/gen-secrets.mjs`. The one identity of the `s3` container; the API and imagor sign in with it. Add them before upgrading a stack that predates storyboards |
| `AUTH_PUBLIC_URL` | yes | `https://<host>/api`. Must be https and not localhost in production |
| `SMTP_URL`, `MAIL_FROM` | yes | Real SMTP server and a sender it accepts. The development Mailpit values are refused |
| `WEB_BIND`, `WEB_PORT` | no | Host address and port of the web container. `127.0.0.1:8080` by default |
| `TRUSTED_PROXY_CIDR` | no | See above |
| `WRITEBACK_*`, `FOLLOW_*` | no | As in `.env.example` |
| `SOURCE_GLOBAL_RATE_FACTOR` | no | Ceiling over every per-Credential bucket, as a multiple of the Source's own budget (default 2, 0 = off) |
| `UPSTREAM_USER_AGENT`, `E621_USER_AGENT`, `DANBOORU_USER_AGENT` | no | Name a contact |
| `GELBOORU_USER_ID`, `GELBOORU_API_KEY`, `E621_*`, `YANDERE_*`, `KONACHAN_*` | no | Server-level read keys; writes never use them |
| `S3_BUCKET`, `S3_REGION` | no | Bucket the API creates for storyboards (`unibooru`) and its region name (`us-east-1`) |
| `STORYBOARD_MAX_BYTES` | no | The largest video that gets a storyboard (256 MiB). Longer ones keep the live preview |
| `SAUCENAO_API_KEY` | no | Turns on SauceNAO reverse search |
| `IMAGOR_RESULT_MAX_AGE_HOURS` | no | Result cache age limit, default 720 |
| `IMAGOR_BROWSER_CACHE_HOURS` | no | `max-age` imagor puts on a sprite, default 720 |
| `MEDIA_RELAY_BASE_URL` | no | Where the browser reaches the Gelbooru media relay, default `/api/media/relay`, right behind this nginx. Set it only when the API is on another origin |

A blank `NAME=` counts as unset everywhere.

### What a production start refuses

Compose stops with a message when any required value is missing or empty (`${VAR:?}`). The API repeats and extends that when `NODE_ENV=production` (the image sets it): it exits at boot, naming every problem, if `AUTH_SECRET`, `IMAGOR_SECRET` or `DATABASE_URL` contain a development placeholder (`dev-only`, `change-me`, `unibooru-dev`), if `AUTH_PUBLIC_URL` is not https or names localhost, if `SMTP_URL` is the development Mailpit or `MAIL_FROM` the development sender, if `FOLLOW_TEST_ENDPOINT` is on, or if a development switch is set (`MEDIA_EXTRA_HOSTS`, a scaled rate limit, a Source base URL that is not https). `migrate` runs the same parser, so a bad configuration fails before anything touches the database.

### Pointing the production API at a fake upstream

Only for tests. Set `ALLOW_FAKE_UPSTREAM=true` and the variables the fake already uses: `DANBOORU_BASE_URL` (or another Source's `*_BASE_URL`) to the fake, `MEDIA_EXTRA_HOSTS=<host>:<port>` so the API may fetch its media over http. From a container, the host is `host.docker.internal` (add `extra_hosts: ["host.docker.internal:host-gateway"]`, as `scripts/smoke/compose.yml` does). `scripts/smoke-prod.mjs` is the worked example.

## Smoke test

```sh
node scripts/smoke-prod.mjs              # builds both images, runs the stack as project unibooru-smoke, tears it down
SMOKE_NO_BUILD=1 node scripts/smoke-prod.mjs
SMOKE_KEEP=1 node scripts/smoke-prod.mjs # leave it running (web on 127.0.0.1:18080, Mailpit on 18025)
```

It generates its own secrets, starts the fake Danbooru from `apps/api` on the host, adds Mailpit as the SMTP sink through `scripts/smoke/compose.yml`, and puts a throwaway self-signed TLS terminator (port 18443) in front of the web port, so the session cookie really is `Secure`. It then checks the health routes through the proxy (liveness and readiness, imagor included), that `/api/metrics` and the OpenAPI document are not reachable, the page and its headers, SPA fallback, asset caching and gzip, that a Source's media URLs point at its own CDN (the fake one), a forged media-relay address and a forged or unsigned `/img` path refused, a video file answering a `Range` request (206), a foreign `Origin` refused, sign-up, the emailed link, login, the cookie flags, a theme preference, a favorite and a collection item, the write-back settling, and the `POST /credentials` limit. `docker compose -p unibooru-smoke down -v` is the only volume removal it does, and the project name is fixed.

## Upgrades and migrations

```sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

`--build` rebuilds both images; `migrate` runs first and `api` starts only after it exits 0, so the schema is current before the new code serves. Migrations are forward-only SQL files in `apps/api/drizzle`, recorded in Drizzle's journal; running them again is a no-op. Back up before upgrading across migrations (below), because rolling back means restoring. If `migrate` fails, `up` fails, the old `api` container stays as it was only if it was running before; check `docker compose ... logs migrate`.

## Backups

- **Postgres** is the only state that matters. `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > unibooru-$(date +%F).dump`. Restore into an empty database with `pg_restore -U ... -d ... --clean --if-exists`. Keep `CREDENTIAL_MASTER_KEY` with the dump, in a different place from it: the dump alone cannot open saved keys, and the key alone is useless without it.
- **Redis** holds a cache, rate-limit counters, ephemeral Credentials (people retype them) and the write-back queue. Losing it loses only queued pushes to Sources that had not been sent yet (Favorites and Votes stay saved in Postgres with their sync state, and retry from the UI) and signs nobody out. It is persisted (AOF) but needs no backup.
- **Storyboards** (`s3-data`, the SeaweedFS volume) hold one sprite and manifest per video that was opened. They are rebuilt from the Source the next time a video opens, so losing them costs a slow first hover and nothing else. To keep them, stop the stack and archive the volume (`docker run --rm -v <project>_s3-data:/data -v "$PWD":/out alpine tar czf /out/s3-data.tgz -C /data .`); do not copy it while `s3` runs.
- **imagor results** are a cache of sprites that can always be served again from `s3-data`. Do not back them up.

### The imagor result cache

imagor writes each sprite it serves to `imagor-result` and, as far as its documented options go, offers expiry but not deletion: `FILE_RESULT_STORAGE_EXPIRATION` makes it stop serving (and re-render) a file older than that, and nothing removes the file. The stack therefore sets expiry from `IMAGOR_RESULT_MAX_AGE_HOURS` (default 720 hours) and runs `imagor-prune`, which every six hours deletes files older than the same age and empty directories. A stack that predates ADR 0017 also has an `imagor-storage` volume of Source originals; nothing uses it now, so `docker volume rm <project>_imagor-storage` once the stack is recreated frees it. There is no size cap in imagor, but it holds only sprites (a few hundred kilobytes each), so the volume stays small (`docker system df -v` shows it). A wiped volume is harmless.

## Rotating CREDENTIAL_MASTER_KEY

1. `node scripts/gen-secrets.mjs` and take the new `CREDENTIAL_MASTER_KEY`.
2. In `.env.production`: put the new key in `CREDENTIAL_MASTER_KEY`, raise `CREDENTIAL_MASTER_KEY_VERSION` by one, and set `CREDENTIAL_PREVIOUS_KEYS=<old version>:<old key>`.
3. `docker compose ... up -d` (the API restarts with both keys and can open old rows).
4. `docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps api node dist/rotate-credentials.cjs`. It re-seals every row on an older version, prints how many, and can be run again.
5. When it reports nothing left, empty `CREDENTIAL_PREVIOUS_KEYS` and `up -d` again.

Rotating `AUTH_SECRET` signs everyone out. Rotating `IMAGOR_SECRET` invalidates sprite URLs in open browsers until they reload; change it in one edit, because API and imagor must agree.

## SMTP

Account verification and password recovery need working mail; without it nobody can finish signing up.

- Implicit TLS (port 465): `SMTP_URL=smtps://user:password@smtp.example.com:465`.
- STARTTLS (587): `SMTP_URL=smtp://user:password@smtp.example.com:587` (nodemailer upgrades when the server offers it).
- URL-encode special characters in the user and password (`@` is `%40`).
- `MAIL_FROM` must be an address the provider lets you send as; set SPF and DKIM for that domain or the links land in spam.
- Check with: sign up, then `docker compose ... logs api | grep -i "mail delivery"` shows a failed send. The sign-up response does not (it must not reveal whether an address exists).

## Logs and monitoring

The API writes one JSON object per line to stdout: `docker compose -f docker-compose.prod.yml logs -f api`. Docker keeps five 10 MB files per container. Every request line has `reqId`, which is also the `X-Request-Id` the browser got back, and an error answer carries the same id in its body, so a report that quotes it leads to the lines. `docker compose ... logs api | jq 'select(.reqId == "...")'` follows one request, including the write-back job it queued. Levels, slow requests, redaction, readiness, metrics and shutdown are in `docs/api-platform.md`.

## Resource sizing

Defaults in the compose file (container limits): postgres 1 GB, api 768 MB, imagor 1 GB, redis 384 MB (256 MB data), web 128 MB. A single-household instance runs comfortably in 2 GB of RAM and 2 CPU cores, with the API the busiest part (it relays Gelbooru's files and builds storyboards). Disk: Postgres stays small (accounts and snapshots), and `s3-data` grows by one sprite per video opened (check `docker system df -v`). SeaweedFS adds about 512 MB of RAM to the limits.

## Troubleshooting

- `docker compose up` stops with `set X`: the named variable is missing or blank in `.env.production`.
- `api` exits at boot with `Invalid environment variables`: the message lists every problem, one per line.
- `migrate` exits non-zero: `logs migrate`. A wrong `POSTGRES_PASSWORD` after the volume was first created is the usual cause: Postgres only reads it when it creates the database. Either restore the old password or reset the role inside the container.
- Sign-up works but no mail arrives: SMTP section. `AUTH_PUBLIC_URL` must be exactly what is in the browser's address bar plus `/api`, or the emailed link opens the wrong place.
- Every login says the origin is not allowed: the page is open on an address other than `AUTH_PUBLIC_URL`'s origin (http vs https, `www.`, another port).
- Too many requests for everyone at once: nginx does not see real client addresses; see `TRUSTED_PROXY_CIDR`.
- Images of a Source do not load: open the browser's network tab. A 403 from its CDN means its hotlink rules changed; set `relay: true` for it in `sourceMedia` (`packages/schemas/src/source.ts`). A blocked request is the Content-Security-Policy: the CDN's host is missing from the same table. Gelbooru's files come from `/api/media/relay/`, whose 403 means a bad signature (was `AUTH_SECRET` rotated?). Seek-bar previews: `docker compose ... logs imagor`.
- A video does not seek: a Gelbooru video: the outer proxy is buffering `/api/media/`; turn buffering off there too (the nginx example in self-hosting.md does).
- Disk full: the imagor result volume (or a leftover `imagor-storage`, see above). Lower `IMAGOR_RESULT_MAX_AGE_HOURS`, or delete files in it by hand (it is only a cache).

## Contract check

`.github/workflows/contract.yml` runs `scripts/contract-check.mjs` weekly (and by hand from the Actions tab). It asks each public Source for one list page and one Post through the real adapters, with a descriptive User-Agent, one request at a time, a three second pause between requests, never a write, never a key of ours. A parse failure means the Source changed its API. Gelbooru needs a key and is skipped unless the repository secrets `CONTRACT_GELBOORU_USER_ID` and `CONTRACT_GELBOORU_API_KEY` exist. It is not part of `pnpm test`, `pnpm e2e` or CI on pushes. Run it locally with `pnpm --filter @unibooru/api exec tsx ../../scripts/contract-check.mjs --requests 1 --only danbooru`.
