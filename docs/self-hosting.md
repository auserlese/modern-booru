# Self-hosting

A production stack is ten containers from `docker-compose.prod.yml`: nginx in front of a Node server that renders the pages, proxying `/api` and `/img` on **one origin**, the API, a one-shot migration, Postgres, Redis, imagor and a small S3 store (SeaweedFS) for video seek-bar previews. Thumbnails, stills and video load in the visitor's browser straight from each Source's CDN (imagor serves only the seek-bar previews), so those Sources see the visitor's address; Gelbooru's files come through the API's relay. Only the web port is published (on `127.0.0.1` by default); put a TLS reverse proxy in front. Everything about the stack is in [deploy.md](deploy.md); this is the short path.

**Prerequisites.** A Linux host with Docker Compose v2.24+ and 2 GB of RAM, a domain name that points at it, a TLS reverse proxy (Caddy below), an SMTP account for the verification and recovery mail, and Node 26 on the machine that runs `scripts/gen-secrets.mjs` (or use any generator, the values are plain random strings).

```sh
git clone <this repository> unibooru && cd unibooru
scripts/selfhost.sh init booru.example.com   # writes .env.production with generated secrets and your address
$EDITOR .env.production                      # SMTP_URL (and MAIL_FROM if you want another sender)
scripts/selfhost.sh up                       # builds, migrates, starts, waits until healthy
```

`scripts/selfhost.sh` needs only Docker and openssl. `status`, `logs [service]`, `backup [file]`, `upgrade` and `down` are in `scripts/selfhost.sh help`. Prefer plain Compose, or have Node 26 and want `scripts/gen-secrets.mjs`? The script is a wrapper over exactly this:

```sh
cp .env.production.example .env.production
node scripts/gen-secrets.mjs               # prints POSTGRES_PASSWORD, AUTH_SECRET, IMAGOR_SECRET, CREDENTIAL_MASTER_KEY, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
$EDITOR .env.production                    # paste them, then AUTH_PUBLIC_URL, SMTP_URL, MAIL_FROM
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build --wait
```

That last command is the one that matters: it builds the two images, starts Postgres and Redis, runs the migrations, then the API, imagor and the web container, and returns when every healthcheck passes. Open the `AUTH_PUBLIC_URL` host (without `/api`).

**Checklist, all required.** `POSTGRES_PASSWORD`, `AUTH_SECRET`, `IMAGOR_SECRET`, `CREDENTIAL_MASTER_KEY`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (generated, never the development values), `AUTH_PUBLIC_URL` (https, the address people use, plus `/api`), `SMTP_URL` and `MAIL_FROM`. Optional: server-level read keys per Source (`GELBOORU_USER_ID` and `GELBOORU_API_KEY`, `E621_*`, `YANDERE_*`, `KONACHAN_*`), `SAUCENAO_API_KEY`, `UPSTREAM_USER_AGENT`. Safe mode is locked for everyone until an owner unlocks it in `/admin` (Settings, Lock Safe mode). Compose refuses to start with a required value missing, and the API refuses to boot with a development default, a non-https `AUTH_PUBLIC_URL` or a leftover test switch, naming each problem.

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
        proxy_buffering off;          # Gelbooru's relayed files, video seeking and downloads stream through
        proxy_read_timeout 300s;
    }
}
server { listen 80; server_name booru.example.com; return 301 https://$host$request_uri; }
```

The host proxy reaches the container through Docker's bridge, inside the default `TRUSTED_PROXY_CIDR`; a proxy anywhere else needs that variable set to its address, or all visitors share one rate limit. Never publish the web port to the internet over plain http (`WEB_BIND=0.0.0.0` only behind a firewall that does the same job).

**Upgrades.** `git pull`, then the same `up -d --build --wait`. The `migrate` service applies new migrations before the API restarts. Back up first when a release adds migrations.

**Backups.** Postgres is the only state that matters: `docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > unibooru.dump`. Keep `CREDENTIAL_MASTER_KEY` safe, apart from the dump, because without it saved Source keys cannot be opened. Redis, the imagor result cache (seek-bar sprites only) and the `s3-data` volume (video seek-bar sprites, built again when a video is opened) are rebuildable. The cache (`imagor-result`) expires after `IMAGOR_RESULT_MAX_AGE_HOURS` (30 days) and a sidecar deletes the aged files; it holds sprites only, so it stays small.

**Rotating `CREDENTIAL_MASTER_KEY`** is the procedure in [Credentials and write-back](how-it-works.md#credentials-and-write-back), run in the containers: put the new key in, raise the version, list the old one in `CREDENTIAL_PREVIOUS_KEYS`, `up -d`, then `docker compose -f docker-compose.prod.yml --env-file .env.production run --rm --no-deps api node dist/rotate-credentials.cjs`, and drop the old key when it reports nothing left.

**SMTP.** Any server: `smtps://user:password@host:465` or `smtp://user:password@host:587`, special characters URL-encoded. `MAIL_FROM` has to be an address your provider lets you send as. Without working mail nobody can verify an account.

**Resources.** Container limits are set in the compose file: about 3.5 GB in total if everything peaks at once, and 2 GB of RAM with 2 cores is plenty for a household. The API is the busy part: it relays Gelbooru's files and builds storyboards.

**Troubleshooting.** Missing variable: compose names it. API exits at boot: `docker compose ... logs api` lists each invalid setting. No mail or a wrong link: `AUTH_PUBLIC_URL`, `SMTP_URL`. "Origin not allowed" on login: the address in the browser differs from `AUTH_PUBLIC_URL`. More in [deploy.md](deploy.md#troubleshooting).

`node scripts/smoke-prod.mjs` proves all of it on this machine: it builds the images, starts the stack as a separate project behind a throwaway TLS terminator with a fake upstream and Mailpit, and drives sign-up to favorites to video ranges (a video Post's file answering `Range`). CI runs it on every push.
