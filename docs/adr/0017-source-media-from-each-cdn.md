# Source media loads from each Source's CDN

Supersedes ADR 0007 for Source media. imagor stays, for storyboard sprites only (ADR 0015).

ADR 0007 put every image behind imagor: resized, AVIF and 24 px placeholder Renditions under signed URLs, and video streamed by the API. We measured it against loading the Source's own files from its CDN, and the CDN won where it counted, so Source media no longer passes through us.

## Measurements

`.scratch/image-delivery-perf/summary-ab.md` (2026-12-10): Danbooru, a production web build behind a local nginx with HTTPS and h2, Chromium, 5 desktop pairs of imagor against direct on fresh post ranges, 2 mobile pairs. Medians.

| | imagor, cold | direct | imagor, already rendered |
| --- | --- | --- | --- |
| grid, above-fold tiles all visible | 1.83 s | 1.10 s | 1.03 s |
| per thumb | 433 ms | 56 ms | 52 ms |
| post page main image visible, small originals | 1.21 s | 0.80 s | 0.73 s |
| post page LCP | 1.63 s | 1.36 s | 1.24 s |
| video `loadeddata` | 1.06 s | 0.88 s | 0.91 s |

On posts imagor had already rendered there was no difference (grid 1.10 s direct against 1.03 s). The cost was the cold path: imagor fetches the original, resizes, encodes, then answers, 433 ms to first byte per thumb and 645 ms for a post's main image, with the tail following the original's size. Every grid also carried a 24 px placeholder request per tile (61 image requests against 34). Behind HTTP/1.1 the cold grid took 4.3 s. The run was local, with a CDN round trip of about 7 ms, so absolute numbers flatter direct; the order held on mobile.

One place direct can lose: when a Source has no sample for a Post, the post page gets the original. In 9 of 25 detail pages it did (81 KB to 19.5 MB; the 19.5 MB one took 2.06 s on a fast link, imagor served the same post as 71 KB).

## Decisions

- **A Rendition is the Source's own file.** URL, real width, real height, one per distinct file, ascending, from the adapter's `thumb`, `display` and `poster` lists. Nothing is resized, converted or cached by us. The 24 px placeholder and the AVIF Rendition are gone; a tile shows its background until the image arrives.
- **One table says how to ask each CDN** (`sourceMedia` in `packages/schemas/src/source.ts`): its hosts, the referrer policy, whether it is relayed. The API reads it to decide what it may fetch, and the web reads it for the Content-Security-Policy (`img-src`, `media-src`) and for every media element's `referrerpolicy`.
- **Referrer, per Source, as measured in Chrome with a normal UA.** Danbooru and e621 (Cloudflare) answer a cross-site request with no Referer with 403, so they get `origin`: our origin and no path. files.yande.re redirects a foreign Referer to the post page, so yande.re gets none. Safebooru and Konachan work either way and get none. A `<video>` has no such attribute and follows the page's `Referrer-Policy` (`strict-origin-when-cross-origin`, which sends our origin cross-site and so satisfies Danbooru and e621).
- **Video plays from the file URL carried on the Post** (`video.url`). The API's `/media/video` relay is gone.
- **Gelbooru is relayed.** Its hotlink guard redirects every Referer but gelbooru.com, and a page cannot send another site's Referer, so its files load from `/api/media/relay/<source>/<signature>/<base64url target>`. The API makes the address when it builds the Post: the signature is an HMAC-SHA256 of the Source and the exact upstream URL, keyed by `AUTH_SECRET` under a `relay` label. The handler verifies it in constant time, checks the target's host against the Source's `sourceMedia` hosts, fetches with the Source's Referer and streams the body with Range and HEAD support. It looks up no Post.
- **Why signed, not looked up.** The first relay was `/media/relay/:postId` and fetched the Post to find the file. A grid of Gelbooru tiles then cost one Gelbooru API call per tile and tripped the rate limiter. A signed address needs no lookup and is still no open proxy: only an address the API made, for a host the Source owns, is served. `MEDIA_RELAY_BASE_URL` (default `/api/media/relay`) is where the browser reaches it.
- **imagor serves storyboard sprites and nothing else.** Sprites live in our S3 bucket; imagor's S3 loader serves them as WebP under `/img`, signed by `IMAGOR_SECRET`. Its HTTP loader, original storage, animation frames and the `imagor-storage` volume are removed. The `imagor-prune` sidecar now only clears the result cache.
- **The `/media/origin` route** (`MEDIA_ORIGIN_SOURCES`, `MEDIA_ORIGIN_BASE_URL`), which let imagor fetch a Source that refused it, is gone: imagor no longer fetches Sources.

## Consequences

- **Privacy.** A Source's CDN sees the visitor's IP address and, for Danbooru and e621, our origin as the Referer. Through imagor only our server's address reached them. Gelbooru still sees only ours.
- **Content-Security-Policy.** `img-src` and `media-src` list every non-relayed Source's hosts (`https://*.donmai.us` and the rest). A new Source host is added in `sourceMedia` and nowhere else.
- **No resizing.** A Source with no sample serves the original to the post page. Slow links pay for it, and the fix is a Source-side one (a sample) or a resizer in front of that Source only.
- **No imagor cache to warm.** The first view of a Post is as fast as the CDN's edge, and the second as fast as the browser's cache. There are no originals on disk to prune or budget.
- **Hotlink tolerance is per Source.** A CDN that starts refusing browsers is switched to the relay by setting `relay: true` for it in `sourceMedia`.
- **imagor remains a service**, the S3 gateway stays internal, and `/api/health/ready` still checks imagor because sprites depend on it.
