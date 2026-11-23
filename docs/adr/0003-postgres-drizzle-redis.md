# Postgres with Drizzle for durable data, Redis for ephemeral data

Postgres (Drizzle) holds Accounts, Collections, Follows, saved Credentials, Preferences and post snapshots. Redis holds the upstream response cache, per-Source and per-key rate-limit buckets, ephemeral Credentials, and BullMQ queues (write-back sync, follow polling). All third-party services run from `docker-compose.yml` at the repo root: postgres, redis, imagor, mailpit.

## Notes from implementation
BullMQ queues carry write-back and follow polling. Migrations are plain drizzle SQL applied by a one-shot `migrate` step in production. The per-credential and per-Source rate-limit buckets live in Redis, with a global per-Source ceiling over them (`SOURCE_GLOBAL_RATE_FACTOR`).
