# Caching

What is cached, where, for how long, and how to measure it. Two surfaces: the requests the API makes to a Source (ADR 0002, ADR 0003) and the media (ADR 0017: Source media loads from each Source's CDN, so its caching is the CDN's and the browser's; ours is the relay and the storyboard sprites).

The results below were measured with `prove:cache`, `prove:media-cache` and `prove:media`, one-off scripts since removed; see git history before the removal to rerun them. The imagor rows and `prove:media-cache` numbers describe the Renditions of ADR 0007, which ADR 0017 retired for Source media; they are kept as history, and still hold for storyboard sprites.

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
| Not found (any of the above) | 30 s | remembered as the same typed error |
| Past TTL | 600 s | served at once, refreshed behind the reader, also while the Source fails |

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
| imagor result cache | persistent, expiring | volume, 168 h dev, 720 h prod, pruned; holds storyboard sprites only | compose files | ok |
| Source media | loaded from the Source's CDN | no copy of ours, so no cache to warm or prune; the browser and the CDN's edge cache it | `.scratch/image-delivery-perf/summary-ab.md` | ok |
| Sprite URL stability | deterministic, relative | correct | `prove:media-cache`: identical across 3 requests, other cookie and language; `/img/...`, no query string | ok |
| Sprite browser headers | long max-age, validators | 168 h, ETag and Last-Modified present, no `Vary` | `prove:media-cache` | ok, max-age is `IMAGOR_BROWSER_CACHE_HOURS` |
| `Vary` fragmentation | none | none: the format is in the signed path, `IMAGOR_AUTO_WEBP` is off | same | ok |
| nginx `/img` | no stripped headers | no stripping | `prove:media-cache`: Cache-Control, Content-Type, Vary, Content-Length equal to imagor direct | ok |
| nginx `proxy_cache` for `/img` | decide | none | imagor answers a repeat from its result file in about 1 ms; a second copy would need a writable volume on a read-only container | ok, not added |
| Media relay (`/api/media/relay/*`, Gelbooru) | Range, HEAD, private | 206 with `Content-Range`; `private, max-age=604800, immutable` for images, `private, max-age=86400` for video; nginx relays the API's header and adds none | `media.e2e.test.ts` | ok |
| Download Range | 206, `Accept-Ranges`, private | correct through nginx (nginx used to cut it to 300 s) | `prove:media-cache` | ok |
| Frontend | no cache busting, small fixed ladder | none: a tile or a post picks among the Source's own files by width (`srcset.ts`) | `srcset.ts` | ok |

## Measurements

`prove:cache` (fake Danbooru behind a counting proxy):

- 10 identical sequential requests: 1 upstream call.
- 20 concurrent identical requests: 1 upstream call.
- Same query with a reader's own key: 1 call for 2 requests, in its own entry.
- 3 requests for a Post that does not exist: 404 x3, 1 upstream call.
- 5 requests while the Source answers `429` with `Retry-After: 30`: 1 upstream call; callers get 429 with the remaining wait.
- Comments: 2 reads, 1 upstream call; after posting one the writer's list is read again and shows it.

Direct against imagor (`.scratch/image-delivery-perf/summary-ab.md`, ADR 0017): per thumb 56 ms direct, 433 ms imagor cold, 52 ms imagor already rendered; grid first screen 1.10 s, 1.83 s, 1.03 s.

`prove:media-cache` (shipped compose imagor, fresh volumes), history of the retired Renditions and still true of sprites:

- 10 Renditions of 5 distinct originals: the Source served 10 files without the original store, 5 with it. Repeating all 10: 0 more.
- Repeat of a Rendition: about 1 ms from imagor's result file (cold: 4 to 150 ms with the original on disk).
- Headers, direct and through nginx: `public, s-maxage=604800, max-age=604800, no-transform, stale-while-revalidate=86400`, ETag and Last-Modified, no `Vary`.

## Settings

| Variable | Default | Effect |
| --- | --- | --- |
| `IMAGOR_BROWSER_CACHE_HOURS` | 168 dev, 720 prod | `max-age` of a storyboard sprite |
| `IMAGOR_RESULT_MAX_AGE_HOURS` | 720 (prod) | sprite result cache age; `imagor-prune` frees the disk every six hours |

## Known limits

- Single flight is per API process. Two API instances can each make one call for the same miss; the Redis rate limiter still bounds the total.
- The 429 backoff is per API process too.
- Browser `no-cache` on viewer-dependent reads costs a revalidation per use. A `max-age` there would show a stale list after Safe mode or the Blacklist changes.
