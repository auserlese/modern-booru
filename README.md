# Unibooru

A booru browser. One fast, dark interface over several image boards (Danbooru, Gelbooru, e621, yande.re, Safebooru, Konachan), served by one backend you can host yourself.

- **One query language** across every Source, with a raw mode for each board's own syntax.
- **Safe mode enforced on the server.** The browser cannot turn it off.
- **Your own keys, kept safe.** Bring a Source API key for this session or save it encrypted on your account. Favorites and votes are written back to the Source.
- **Fast media.** Thumbnails, stills, gifs and video load straight from each Source's CDN (Gelbooru's through a signed relay), with seek-bar previews built once and served from your own S3 store through imagor.
- **Accounts and preferences**, email verification, collections, follows, saved searches.

Vocabulary is in [CONTEXT.md](CONTEXT.md). Decisions are in [docs/adr](docs/adr).

## Self-host it

You need a Linux host with Docker Compose v2.24+ and 2 GB of RAM, a domain pointing at it, and an SMTP account for the verification mail. No Node needed.

```sh
git clone <this repository> unibooru && cd unibooru
scripts/selfhost.sh init booru.example.com    # writes .env.production with fresh secrets
$EDITOR .env.production                       # set SMTP_URL
scripts/selfhost.sh up                        # builds, migrates, starts, waits until healthy
```

Then put a TLS reverse proxy in front of `127.0.0.1:8080` (a two-line Caddy config is in the guide). Full guide, upgrades, backups and troubleshooting: [docs/self-hosting.md](docs/self-hosting.md). Operations detail: [docs/deploy.md](docs/deploy.md).

| Command | Does |
| --- | --- |
| `scripts/selfhost.sh init <domain>` | Create `.env.production` with generated secrets |
| `scripts/selfhost.sh up` | Build and start or update the stack |
| `scripts/selfhost.sh status`, `logs [service]` | See what is running |
| `scripts/selfhost.sh backup [file]` | Dump the database |
| `scripts/selfhost.sh upgrade` | `git pull`, then `up` |
| `scripts/selfhost.sh down` | Stop, keep the data |

## Develop it

You need Node 26.13.1 (`.nvmrc`), pnpm 12.21.0 and Docker.

```sh
pnpm install
cp .env.example .env
pnpm dev            # Postgres, Redis, imagor (storyboard sprites), S3 (SeaweedFS) and Mailpit in Docker, then the API and web app in watch mode
```

Open http://localhost:5173. No board account is needed: `pnpm e2e` drives the whole app against recorded fixtures.

| Command | Does |
| --- | --- |
| `pnpm dev` | Services, API and web in watch mode |
| `pnpm lint` | Type-aware lint, including the architecture import boundaries |
| `pnpm typecheck` | `tsc` in every package |
| `pnpm test` | Unit and browser tests |
| `pnpm build` | Build every package |
| `pnpm e2e` | Browser end-to-end tests on their own ports and data |
| `pnpm gen:api` | Regenerate the OpenAPI document and the API client |

All commands, the e2e stack, migrations and the generated client: [docs/development.md](docs/development.md). To send a change: [CONTRIBUTING.md](CONTRIBUTING.md).

## Layout

| Path | What |
| --- | --- |
| `apps/web` | React 19 app rendered on the server for search engines (React Router framework mode, Tailwind v4, TanStack Query), Feature-Sliced Design |
| `apps/api` | NestJS on Fastify, OpenAPI, Drizzle (Postgres), Redis, BullMQ |
| `packages/schemas` | Shared zod schemas: Post, Tag, Capability, Page, typed API errors |
| `packages/query` | The query language: parser, serializer, per-Source compiler, local filter |
| `packages/api-client` | Types and zod schemas generated from the API's OpenAPI document |
| `docker-compose.yml` | Development services |
| `docker-compose.prod.yml` | The production stack |

## Documentation

| Read | For |
| --- | --- |
| [docs/self-hosting.md](docs/self-hosting.md) | Installing and running it for real |
| [docs/deploy.md](docs/deploy.md) | Containers, networks, configuration, monitoring, troubleshooting |
| [docs/development.md](docs/development.md) | Working on the code, tests, scripts |
| [docs/how-it-works.md](docs/how-it-works.md) | Browsing, accounts, credentials, write-back, media |
| [docs/sources.md](docs/sources.md) | What each Source needs and supports |
| [docs/caching.md](docs/caching.md), [docs/api-platform.md](docs/api-platform.md) | Caches, limits, logs, metrics |

## License

[MIT](LICENSE). Unibooru is not affiliated with any image board. Respect each Source's terms and rate limits.
