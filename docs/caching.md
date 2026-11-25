# Caching

What is cached, where, for how long, and how to measure it. Two surfaces: the requests the API makes to a Source (ADR 0002, ADR 0003) and the images (ADR 0007).

Run the measurements yourself (Docker, `.env`, built API; each uses its own ports, Postgres database and Redis db 7, never the dev stack):

```
pnpm prove:cache         # upstream requests against a counting fake Danbooru
pnpm prove:media-cache   # imagor (shipped compose config), prod nginx template, video Range
```

## Upstream requests

Every Source read goes through `UpstreamCache.remember` (Redis, key prefix `cache:`). Key shape: `<resource>:<source>@<8 hex of base URL>:<scope>:<normalized parameters>`. `scope` is `shared` (anonymous and server key) or `k<hash of the reader's Credential>`. Lists also hash the compiled upstream query, cursor, limit and Safe mode. Different upstreams, Credentials and Safe mode never share an entry.

| Resource | TTL | Notes |
| --- | --- | --- |
| Post list page | 60 s | key includes Safe mode |
| Showcase (`GET /posts/showcase`, the login art) | 3600 s | one entry per Source, read as an anonymous visitor so every viewer shares it; an empty answer is an error, never kept |
| Post detail | 300 s | Safe mode and Blacklist applied after the cache; dropped when a favorite or vote is pushed |
| Tag, autocomplete, tag knowledge | 3600 s, 300 s, 3600 s | |
| Pools, pool, pool posts | 300 s, 300 s, 120 s | |
| Notes | 600 s | |
| Comments | 60 s | dropped for the writer and for `shared` when a comment is posted |
| Reverse search | 86400 s | |
| Not found (any of the above) | `UPSTREAM_NEGATIVE_TTL_SECONDS` (30 s) | remembered as the same typed error |
| Past TTL | `UPSTREAM_CACHE_STALE_SECONDS` (600 s) | served at once, refreshed behind the reader, also while the Source fails |

Not cached on purpose: the credential check ("Save & test"), the snapshot refresh of a Collection item, Follow polling (needs fresh data, paced by its scheduler), writes. Post actions and the Source list read Postgres and static config, not a Source.

## Audit

Verdicts: ok (already right), fixed (gap closed on this branch), open (left, reason below).

| Surface | Expected | Observed before | Evidence | Verdict |
| --- | --- | --- | --- | --- |
| Read-through on every read path | each Source read cached | all but comments | grep of adapter calls; `comments.service.ts` called the adapter directly | fixed: comments cached 60 s |
| Cache key identity | source@hash, Credential scope, Safe mode | correct | `cache-identity.e2e.test.ts`; `prove:cache` step 3 (own key: 1 more call, anonymous entry untouched) | ok |
| Single flight | N concurrent identical misses make 1 call | none, each missed and called | `prove:cache`: 20 concurrent requests -> 1 upstream call (the code had no coalescing) | fixed |
| Stale while revalidate / stale on error | no herd at expiry, a failing Source costs readers nothing | hard expiry | `cache.test.ts` (one refresh for 10 readers, stale served while the Source fails) | fixed |
| Negative results | a dead link does not reach the Source on every view | every view reached it | `prove:cache`: 3 requests for a missing Post -> 1 upstream call | fixed |
| Errors never stored as success | 429 and 5xx not cached | correct | `cache.test.ts` | ok |
| 429 backoff | Retry-After honoured | next request called the Source again | `prove:cache`: 5 requests while the Source answers 429 -> 1 upstream call, callers get 429 with `retryAfterSeconds` | fixed (in-process, per bucket) |
| Global per-Source ceiling before the call | applied | correct | `upstream-client.test.ts` | ok |
| Write invalidation | favorite, vote, comment drop what they changed | none | `writeback.e2e.test.ts` | fixed |
| API response headers | `Cache-Control`, `ETag`, `Vary` on reads, private vs public correct | none; nginx forced `no-store` on all `/api` | `prove:cache`: `private, no-cache`, `Vary: Cookie`, weak ETag, `If-None-Match` -> 304 | fixed |
| imagor result cache | persistent, expiring | volume, 168 h dev, 720 h prod, pruned | compose files | ok |
| Original reused across Renditions | a second size does not refetch | one Source fetch per Rendition | `prove:media-cache`: 10 Renditions of 5 originals -> 10 fetches before, 5 after | fixed (`imagor-storage` volume) |
| Rendition URL stability | deterministic, relative | correct | `prove:media-cache`: identical across 3 requests, other cookie and language; `/img/...`, no query string | ok |
| Rendition browser headers | long max-age, validators | 168 h, ETag and Last-Modified present, no `Vary` | `prove:media-cache` | ok, max-age now `IMAGOR_BROWSER_CACHE_HOURS` |
| `Vary` fragmentation | none | none: the format is in the signed path, `IMAGOR_AUTO_WEBP` is off | same | ok |
| nginx `/img` | no stripped headers | no stripping | `prove:media-cache`: Cache-Control, Content-Type, Vary, Content-Length equal to imagor direct | ok |
| nginx `proxy_cache` for `/img` | decide | none | imagor already answers a repeat from its result file in about 1 ms; a second copy would need a writable volume on a read-only container | ok, not added |
| Video Range | 206, `Accept-Ranges`, cacheable | correct | `prove:media-cache`: `bytes=0-99` -> 206, 100 bytes, `Content-Range`, `private, max-age=86400`, same through nginx | ok (nginx used to cut it to 300 s) |
| Origin route and allowlist | allowlist intact | intact | `policy.test.ts`, `origin-signature.test.ts`, `prove:media` | ok |
| Frontend | no cache busting, small fixed ladder | thumb 720 cap, display 1280 and 1920, poster 720, placeholder 24 | `imagor.ts`, `srcset.ts`; the browser picks one candidate per `sizes` | ok |

## Measurements

`prove:cache` (fake Danbooru behind a counting proxy):

- 10 identical sequential requests: 1 upstream call.
- 20 concurrent identical requests: 1 upstream call.
- Same query with a reader's own key: 1 call for 2 requests, in its own entry.
- 3 requests for a Post that does not exist: 404 x3, 1 upstream call.
- 5 requests while the Source answers `429` with `Retry-After: 30`: 1 upstream call; callers get 429 with the remaining wait.
- Comments: 2 reads, 1 upstream call; after posting one the writer's list is read again and shows it.

`prove:media-cache` (shipped compose imagor, fresh volumes, 300 ms between Renditions):

- 10 Renditions of 5 distinct originals: the Source served 10 files without the original store, 5 with it. Repeating all 10: 0 more.
- Repeat of a Rendition: about 1 ms from imagor's result file (cold: 4 to 150 ms with the original on disk).
- Headers, direct and through nginx: `public, s-maxage=604800, max-age=604800, no-transform, stale-while-revalidate=86400`, ETag and Last-Modified, no `Vary`.

## Settings

| Variable | Default | Effect |
| --- | --- | --- |
| `UPSTREAM_CACHE_STALE_SECONDS` | 600 | stale window of the upstream cache; 0 turns it off |
| `UPSTREAM_NEGATIVE_TTL_SECONDS` | 30 | how long a not found is remembered; 0 turns it off |
| `IMAGOR_ORIGINAL_MAX_AGE_HOURS` | 24 | how long imagor keeps an original it fetched; `imagor-prune` frees the disk every six hours |
| `IMAGOR_BROWSER_CACHE_HOURS` | 168 dev, 720 prod | `max-age` of a Rendition |
| `IMAGOR_RESULT_MAX_AGE_HOURS` | 720 (prod) | result cache age, existing |

Disk budget: `imagor-storage` holds one day of the originals you opened, typically a few hundred megabytes to a few gigabytes. Lower `IMAGOR_ORIGINAL_MAX_AGE_HOURS` if it grows.

## Known limits

- Single flight is per API process. Two API instances can each make one call for the same miss; the Redis rate limiter still bounds the total.
- The 429 backoff is per API process too.
- imagor saves an original after it has answered, so two Renditions of a Post requested within the same few hundred milliseconds both fetch it. A grid asks for one width per Post, so this costs little. Fully closing it needs an origin cache in the API (the origin route today only relays).
- The origin route (`MEDIA_ORIGIN_SOURCES`) does not forward validators; imagor does not send conditional requests, and the stored original already covers the reuse.
- Browser `no-cache` on viewer-dependent reads costs a revalidation per use. A `max-age` there would show a stale list after Safe mode or the Blacklist changes.
