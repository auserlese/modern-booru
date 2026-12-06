# API platform: pino, terminus, a metrics endpoint, one error filter, and what was left out

The API had feature modules and little around them: a console logger, a health route that always answered 200, Nest's default error bodies and no way to follow one request through logs, jobs and failures. It now has a `platform/` layer: `nestjs-pino` as the logger, a request id carried through `nestjs-cls` into queued jobs, one global exception filter that answers `application/problem+json`, `@nestjs/terminus` for liveness and readiness, a Prometheus `/metrics` behind a bearer token, `@fastify/helmet`, an explicit body limit, a request timeout and a per-address baseline rate limit. The audit, the variables and the operations are in `docs/api-platform.md`.

Skipped on purpose, each because something already does the job or the cost is not earned yet:

- `@nestjs/config`: `env.ts` already validates with zod, fails with one line per variable and holds the production rules. A second schema would drift from it.
- `@nestjs/throttler`: Better Auth limits sign-in, sign-up and recovery by address, `UserRateLimit` limits routes by Account or address, and the Redis token buckets limit what reaches a Source. The one gap, routes with no limit, is closed by a default rule in the existing guard. Their counters are in memory, which is correct for one API process.
- `@fastify/compress`: the API is only reached through nginx, which compresses; compressing in both places wastes CPU and double-encodes.
- OpenTelemetry tracing: the API is one process in front of Postgres, Redis and six Sources, and a request id already ties a request to its log lines, its error and its queued jobs. Auto-instrumentation has to be loaded before everything else and the API ships as a CJS bundle, so it needs a separate preload entry and an exporter to run somewhere. Deferred until there is a collector to send to; the request id is already the trace id to use.
- `@willsoto/nestjs-prometheus`: the client library is a few lines on its own and the registry is injected where it is used.

## Notes from implementation
The Prometheus client is `@prometheus-io/client`, the successor to the deprecated `prom-client` (same API). Logging, the request id and the shutdown handler are decisions that are easy to undo wrongly, so here is why they are as they are.

The request id is the caller's `X-Request-Id` when it matches `[A-Za-z0-9._:-]{1,128}`, else a UUID. It is computed once per request and remembered on the request object, because Fastify, pino-http and the CLS middleware each ask for one. Queue producers stamp `requestId` on the job (write-back and follow jobs); the worker re-enters it, and pino's `mixin` adds it as `reqId` to every line the job writes. The id is data in Redis, never a secret.

Nothing logs a body or a header. The request serializer keeps method, path and the query with `login`, `api_key`, `password` and token values masked; `redact()` (the existing text masker, extended with URL passwords, `login` and failed-statement parameters) runs over every message and error, and pino's `redact` blanks secret-named fields in logged objects. Better Auth's own console output goes through the same logger. Probes and `/metrics` are not logged. 4xx answers log at warn from the request line and at info from the filter, which adds the code and no stack; 5xx log at error once, from the filter, with the stack (the request line for a 5xx carries no error of its own).

Readiness is a different question from liveness. The container healthcheck is `/health/live` (restarting a container because Postgres is down fixes nothing); `/health/ready` is for whatever decides to send traffic, and it flips to 503 as soon as shutdown starts. `/health` keeps its shape and always answers 200, because the web app's panel reads it.

Shutdown is our handler, not Nest's `enableShutdownHooks`, which closes the app and then re-raises the signal, so every clean stop looked like exit 143. The handler closes the app and exits 0; a timer exits 1 after 25 seconds. Answers sent while closing carry `Connection: close`: without it a keep-alive connection that served a request in flight kept the listener open until the 72 s idle timeout.

`/metrics` is off until `METRICS_TOKEN` is set, needs the bearer token, is excluded from the OpenAPI document, and nginx answers 404 for `/api/metrics`. The token is the second lock; the first is that nginx never forwards the path. The API code keeps the OpenAPI document off in production unless `OPENAPI_ENABLED=true`, since it lists every route; the production compose file turns it on by default so users can read it at `/api/openapi.json`.

nestjs-pino keeps one root logger per process (the first app's options win). That is right for the server and means tests that need a log stream share one sink per test file.
