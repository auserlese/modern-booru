#!/usr/bin/env sh
# Run a production Unibooru with nothing installed but Docker and openssl (no Node, no pnpm).
#
#   scripts/selfhost.sh init booru.example.com   # writes .env.production with fresh secrets
#   scripts/selfhost.sh up                       # builds and starts the stack
#   scripts/selfhost.sh help                     # every command
#
# docs/self-hosting.md explains each step and the variables.
set -eu

cd "$(dirname "$0")/.."
ENV_FILE=".env.production"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file $ENV_FILE"

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

need() { command -v "$1" >/dev/null 2>&1 || die "$1 is required but not installed"; }

need_env_file() { [ -f "$ENV_FILE" ] || die "$ENV_FILE not found; run: scripts/selfhost.sh init <domain>"; }

set_var() {
  # set_var NAME VALUE: replace the NAME= line. | is the sed delimiter, so a | in VALUE is refused.
  case "$2" in *'|'*|*'&'*|*'\'*) die "$1 may not contain | & or \\" ;; esac
  grep -q "^$1=" "$ENV_FILE" || die "$ENV_FILE has no $1= line"
  sed -i.bak "s|^$1=.*|$1=$2|" "$ENV_FILE" && rm -f "$ENV_FILE.bak"
}

get_var() { sed -n "s/^$1=//p" "$ENV_FILE" | head -n 1; }

cmd_init() {
  need openssl
  domain="${1:-}"
  [ -n "$domain" ] || die "usage: scripts/selfhost.sh init <domain>   (for example booru.example.com)"
  case "$domain" in *://*|*/*) die "give the bare host name, not a URL: $domain" ;; esac
  [ ! -e "$ENV_FILE" ] || die "$ENV_FILE already exists; delete it first only if the stack has no data worth keeping (a new CREDENTIAL_MASTER_KEY cannot open saved keys)"

  cp .env.production.example "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  set_var POSTGRES_PASSWORD "$(openssl rand -hex 24)"
  set_var AUTH_SECRET "$(openssl rand -base64 32)"
  set_var IMAGOR_SECRET "$(openssl rand -hex 32)"
  set_var CREDENTIAL_MASTER_KEY "$(openssl rand -base64 32)"
  set_var S3_ACCESS_KEY_ID "$(openssl rand -hex 10)"
  set_var S3_SECRET_ACCESS_KEY "$(openssl rand -hex 24)"
  set_var AUTH_PUBLIC_URL "https://$domain/api"
  set_var MAIL_FROM "Unibooru <no-reply@$domain>"

  cat <<EOF
Wrote $ENV_FILE with fresh secrets for https://$domain.

Two things are left, and the stack will not start without them:
  1. Set SMTP_URL in $ENV_FILE (smtps://user:password@host:465). Nobody can verify an account without working mail.
  2. Put a TLS reverse proxy in front of 127.0.0.1:8080 (Caddy example in docs/self-hosting.md).

Then: scripts/selfhost.sh up
Back up CREDENTIAL_MASTER_KEY somewhere safe, apart from database dumps.
EOF
}

cmd_up() {
  need docker
  need_env_file
  [ -n "$(get_var SMTP_URL)" ] || die "SMTP_URL is empty in $ENV_FILE"
  # shellcheck disable=SC2086
  $COMPOSE up -d --build --wait
  printf 'Up. Web container: http://%s:%s (put your TLS proxy in front of it).\n' "$(get_var WEB_BIND)" "$(get_var WEB_PORT)"
}

cmd_backup() {
  need docker
  need_env_file
  out="${1:-unibooru-$(date +%Y%m%d-%H%M%S).dump}"
  [ ! -e "$out" ] || die "$out already exists"
  # shellcheck disable=SC2086
  $COMPOSE exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$out" || { rm -f "$out"; die "pg_dump failed"; }
  printf 'Wrote %s. Keep CREDENTIAL_MASTER_KEY safe and apart from it.\n' "$out"
}

cmd_upgrade() {
  need git
  git diff --quiet && git diff --cached --quiet || die "the working tree has local changes; commit or stash them first"
  git pull --ff-only
  printf 'If this release adds migrations, take a backup first: scripts/selfhost.sh backup\n'
  cmd_up
}

cmd_help() {
  cat <<'EOF'
scripts/selfhost.sh <command>

  init <domain>      create .env.production from the template, with generated secrets
  up                 build the images and start (or update) the stack, wait until healthy
  down               stop the stack, keep the data
  status             show each container and its health
  logs [service]     follow logs (api, web, postgres, redis, imagor, s3), all by default
  backup [file]      pg_dump the database to a file
  upgrade            git pull --ff-only, then up
  help               this text

Data lives in Docker volumes; "down" never removes them.
EOF
}

command="${1:-help}"
[ $# -eq 0 ] || shift
case "$command" in
  init) cmd_init "$@" ;;
  up) cmd_up ;;
  down) need docker; need_env_file; $COMPOSE down ;;
  status) need docker; need_env_file; $COMPOSE ps ;;
  logs) need docker; need_env_file; $COMPOSE logs -f --tail 100 "$@" ;;
  backup) cmd_backup "$@" ;;
  upgrade) cmd_upgrade ;;
  help|-h|--help) cmd_help ;;
  *) cmd_help >&2; die "unknown command: $command" ;;
esac
