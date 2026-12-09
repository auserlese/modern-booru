# API platform

What the NestJS API has around its feature modules (logs, errors, health, metrics, limits, shutdown), what was added and what was left out on purpose. The decision is `docs/adr/0011-api-platform-modules.md`. The code is in `apps/api/src/platform/`; `configure-app.ts` and `app.module.ts` wire it.

## Audit

Verdicts: had (already there, kept), added, skipped (reason given).

| Concern | Before | Verdict | What |
| --- | --- | --- | --- |
| Logger | Nest's `ConsoleLogger` through a regex masking subclass; plain text, no request id, no request line | added | `nestjs-pino` (pino) is Nest's logger (`bufferLogs` + `useLogger`): JSON, ISO time, level names, one line per request, pretty only outside production |
| Redaction | `redact()` over text | kept, extended | Same function now masks messages and error text; pino `redact` blanks secret fields in objects; the request line logs method and path only (query values masked), never headers or bodies; `login` and URL passwords added |
| Request id | none | added | `X-Request-Id` in (when well formed) or a UUID, echoed on every answer, on every log line and in error bodies; one id shared by Fastify, pino and the CLS context |
| Context in jobs | none | added | `nestjs-cls` holds the id; write-back and follow jobs carry `requestId`, the worker re-enters it, its lines log `reqId` |
| Upstream calls | none | added | One debug line per call (source, host, method, status, ms; no URL) and the same event feeds metrics |
| Error answers | Nest defaults plus `SourceErrorFilter` | added | One global filter, `application/problem+json`, request id, validation `errors`; 5xx never carries its own message in production; 5xx logged at error with stack, 4xx at info without, a Source timeout (`upstream_timeout`) at warn without |
| Health | `GET /health`, always 200, Postgres and Redis | added | `@nestjs/terminus`: `/health/live` and `/health/ready` (Postgres, Redis, imagor in production, for the storyboard sprites, queues). `/health` unchanged (the web panel) |
| Graceful shutdown | `enableShutdownHooks` (exit 143, keep-alive held the listener) | fixed | SIGTERM closes the listener, finishes requests in flight, closes workers, Redis, pool, exits 0; a deadline exits 1; answers sent while closing carry `Connection: close` |
| Security headers | none | added | `@fastify/helmet` for JSON (CSP `default-src 'none'`, `frame-ancestors 'none'`, `nosniff`, no HSTS: nginx owns it) |
| CORS | `enableCors({ origin: CORS_ORIGINS })` | kept, tested | Empty list sends no CORS header; a listed origin is echoed, nothing else. One origin in production, so none is needed |
| Rate limiting | Better Auth per-address limits on sign-in, sign-up, recovery; `UserRateLimit` per route; per-Source token buckets in Redis | kept, one gap closed | `@nestjs/throttler` skipped (duplicate). Routes with no limit now share a per-address baseline (1200 a minute); health, metrics and media are exempt |
| Body size | Fastify's 1 MiB, nginx 5 MB | made explicit | a fixed 1 MiB limit, answered 413 in the problem shape |
| Trust proxy | `x-forwarded-for` read by hand | added | `TRUST_PROXY` for Fastify's `request.ip` (logs); compose sets the Docker ranges. Rate limits still use `x-forwarded-for` |
| Config | zod `env.ts`, fails with one line per bad variable | kept | `@nestjs/config` skipped. `main.ts` parses before Nest starts, prints the message, exits 1 (no stack) |
| Metrics | none | added | `/metrics` (Prometheus client): HTTP duration by route pattern, upstream calls by Source and status, cache hits by resource, queue depth, Node defaults. Off until `METRICS_TOKEN` is set, bearer auth, nginx answers 404 |
| Tracing (OpenTelemetry) | none | skipped | See ADR 0011 |
| Compression | nginx gzip | skipped | The API is only reached through nginx; `@fastify/compress` would compress twice |
| OpenAPI | Swagger UI at `/docs/` (public as `/api/docs/`, `/docs` redirects there), JSON at `/openapi.json` (`/api/openapi.json`). The UI route gets its own CSP, the rest of the API stays `default-src 'none'` | open in production | The API code is off in production unless `OPENAPI_ENABLED=true`; `docker-compose.prod.yml` sets it true by default (`OPENAPI_ENABLED=false` closes it); always on in development and in `pnpm gen:api` |
| Validation | `ZodValidationPipe` global, `ZodSerializerInterceptor` | kept | |
| Request timeout | none | added | Interceptor, a fixed 30 s limit answers 504; `@NoRequestTimeout()` on video, origin and download routes |
| Redis-backed limiter store | `MemoryUserRateStore` | skipped | One API process per deployment; a restart forgetting counters is acceptable. Move it behind `USER_RATE_STORE` if the API is ever replicated |

## Environment variables

All optional. Parsed by `apps/api/src/config/env.ts`; the same list with comments is in `.env.example`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` refuses development secrets and pretty logs |
| `LOG_LEVEL` | `info` | `fatal` to `trace`, or `silent`. `debug` adds the upstream call lines |
| `LOG_FORMAT` | `auto` | `auto` is pretty in a terminal outside production, JSON otherwise; `json`; `pretty` (refused in production) |
| `TRUST_PROXY` | `false` | `true`, a hop count, or CIDRs. Compose sets the private ranges |
| `OPENAPI_ENABLED` | on outside production | Serve `/openapi.json` |
| `METRICS_TOKEN` | unset | 16+ characters. Unset means `/metrics` answers 404 |
| `POSTHOG_PROJECT_TOKEN` | unset | The PostHog project token. Unset sends nothing. Every unhandled 5xx and every crash of the API and worker becomes an `$exception` (message and stack masked like the logs, 4xx and a Source timeout never sent: `upstream_requests_total` counts those), sent under the browser's `X-POSTHOG-DISTINCT-ID` only, never the Account id, and creating no person profile. The queue is flushed on shutdown. The production compose file defaults it to `VITE_PUBLIC_POSTHOG_PROJECT_TOKEN` |
| `POSTHOG_HOST` | `https://us.i.posthog.com` | `https://eu.i.posthog.com` for an EU project. Defaults to `VITE_PUBLIC_POSTHOG_HOST` in the production compose file |

## Watching logs

Development: `.env.example` sets `LOG_FORMAT=pretty`, so `pnpm dev` prints one colored line per event, with the request id and context at the end. `LOG_LEVEL=debug` adds Nest's startup lines and one line per Source call:

```
[01:19:36.140] WARN: request completed {"reqId":"pretty-demo","req":{"method":"GET","url":"/nope",...},"res":{"statusCode":404},"durationMs":9}
```

Anything else (production containers, a log file, a bug report): the lines are JSON.

```
docker compose -f docker-compose.prod.yml logs -f api | pnpm exec pino-pretty      # readable, needs the dev install
docker compose -f docker-compose.prod.yml logs api | jq -c 'select(.level == "error")'
docker compose -f docker-compose.prod.yml logs api | jq -c 'select(.reqId == "<id from the error body or X-Request-Id>")'
```

A request line has `reqId`, `req.method`, `req.url` (query values that can hold a key are `[redacted]`), `res.statusCode` and `durationMs`. Level is info below 400, warn for 4xx and for a request over one second (`msg: "slow request"`), error for 5xx. Probes (`/health/live`, `/health/ready`) and `/metrics` are not logged. A line from a write-back or follow job has `reqId` of the request that queued it, so one id follows a favorite from the browser to the push to the Source.

Never logged: request or response bodies, headers, cookies, `Authorization`, `unibooru_cred`, passwords, API keys, Source URLs with their query. Error text and stacks go through the same masking, including the password in a connection string and the parameters of a failed SQL statement.

## Errors

```
HTTP/1.1 500   content-type: application/problem+json
{"type":"about:blank","title":"Internal Server Error","status":500,
 "detail":"Something went wrong on our side. Quote the request id if you report it.",
 "message":"Something went wrong on our side. Quote the request id if you report it.",
 "requestId":"prod-timeout-demo"}
```

`message` is what the UI reads. `code`, `retryAfterSeconds` and `terms` are the existing typed errors, unchanged (an upstream 429 still sends `Retry-After`). A validation failure adds `errors: [{ path, message }]`. Outside production the `detail` of a 5xx is the error's own message; the stack is never in a body.

## Health

| Route | Answers | For |
| --- | --- | --- |
| `GET /health` | always 200, `ok` or `degraded` for Postgres and Redis | the web app's health panel |
| `GET /health/live` | 200 while the process answers | the container healthcheck (Dockerfile) |
| `GET /health/ready` | 200, or 503 naming what is down (`postgres`, `redis`, `imagor`, `queues`); 503 `shutting_down` while closing | a load balancer, or you |

Readiness messages are `unreachable` or `timed out`, never an address. The queue check is skipped, and reported down, when Redis is down (it would only queue commands behind the dead connection).

## Metrics

`GET /metrics` with `Authorization: Bearer $METRICS_TOKEN`, from inside the compose network (`docker compose exec api node -e "..."`, or a Prometheus container on `edge`). Through nginx it is 404.

| Metric | Labels |
| --- | --- |
| `http_request_duration_seconds` (histogram) | `method`, `route` (the pattern, `unmatched` for 404s), `status` |
| `upstream_requests_total`, `upstream_request_duration_seconds` | `source`, `status` (HTTP status, `timeout` or `unreachable`) |
| `upstream_cache_events_total` | `resource` (`posts`, `post`, `tags`...), `result` (`hit`, `stale`, `negative`, `miss`, `coalesced`) |
| `catalog_refresh_total` | `source`, `result` (`ok`, `failed`) |
| `queue_jobs` (gauge, read at scrape) | `queue` (`writeback`, `follows`, `history`, `catalog`), `state` |
| `process_*`, `nodejs_*` | Node defaults |

Prometheus scrape config:

```yaml
scrape_configs:
  - job_name: unibooru-api
    authorization: { credentials: "<METRICS_TOKEN>" }
    static_configs: [{ targets: ["api:3000"] }]
```

## Shutdown

SIGTERM or SIGINT: log the signal, stop listening, answer what is in flight (`Connection: close`, readiness 503), close the BullMQ workers, Redis and the Postgres pool, log `closed cleanly`, exit 0. A request still running after 25 seconds is cut and the process exits 1. Compose gives the container 30 s (`stop_grace_period`). The standalone worker (`dist/worker.cjs`) does the same without a listener.

## Tests

`src/platform/*.e2e.test.ts` and its subfolders: redaction (query, cookie, header, body, object, connection string), request id echo and propagation into a real BullMQ job, slow requests, error body shape in production and development, validation errors, upstream 429 compatibility, request timeout and its opt-out, readiness with each dependency down, metrics auth and labels, baseline limit, security headers, CORS, body limit, OpenAPI off in production, shutdown with a request in flight. `src/auth/login-throttle.e2e.test.ts` covers the sign-in limit.

## Open items

- `UserRateLimit` and Better Auth keep their counters in memory (see the audit).
- No tracing (ADR 0011).
- `scripts/smoke-prod.mjs` was updated for the new routes but needs Docker builds; it was not run with this change.
