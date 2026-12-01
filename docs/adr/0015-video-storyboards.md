# A video's seek-bar preview is a sprite built once and kept in our own S3

The seek-bar preview was a second `<video>` that seeked through `/media/video/:id` on every hover. Each seek is a range request to the Source CDN, and the CDNs are slow and rate-limited, so the preview lagged and cost a request per mouse move. A Source gives us no thumbnails strip, so we cut one ourselves.

**Decision.** For each video the API builds one sprite image (a grid of 160 px wide frames, at most 100 of them, one per second at least) and a small JSON manifest, and stores both in a self-hosted S3 bucket. The web app draws the sprite as a CSS background and moves it with the pointer, so a hover costs no request.

- **Where.** SeaweedFS (`chrislusf/seaweedfs`, the `s3` service) with one volume. It is the only S3 we depend on; any S3-compatible store would do, but SeaweedFS is one container with one admin key from the environment.
- **Who serves it.** imagor, through its S3 loader, as `filters:format(webp):quality(80)/<object key>` under the same signed-URL scheme as every other Rendition. The bucket is never public and the browser never talks to S3. imagor's HTTP loader keeps handling `http(s)://` targets, so no existing image path changes.
- **When it is built.** `POST /posts/:id/storyboard` (`ensureStoryboard`) is how the player asks. It is a POST because asking starts a build when none exists. It answers `pending`, `unavailable` or `ready` from state it derives (manifest in the bucket, job in the queue), and the player asks again every few seconds while `pending`. One BullMQ queue, `jobId` equal to the object key, so a second ask is the same job. A failed job is kept for an hour and reads as `unavailable`, then is tried again.
- **How.** The worker downloads the original through the same fetcher the media route uses, runs `ffprobe` and one `ffmpeg` pass, uploads the sprite and manifest, deletes the temp file. The object key carries the file size, so a replaced file builds a new sprite.
- **Fallback.** No `S3_ENDPOINT`, a failed build, a video over `STORYBOARD_MAX_BYTES` (256 MiB) or a non-video all answer `unavailable`, and the player keeps the old live preview. The feature is off until the API is told where the store is.

**Consequences.**

- The API image carries ffmpeg (`apk add ffmpeg`), which makes it larger.
- The first build of a video downloads the whole original, once, from a slow Source. That is the price of a hover that costs nothing afterwards, and why the size cap exists. Until it finishes the player shows the live preview.
- SeaweedFS is another service and another volume (`s3-data`) in the production stack, on an internal network only the API and imagor share. It is the only data besides Postgres that is not a cache, but every object in it can be rebuilt from the Sources, so backing it up saves rebuild time and nothing else.
- Two new secrets, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, generated with the others. An existing deployment must add them before the next `up`.
