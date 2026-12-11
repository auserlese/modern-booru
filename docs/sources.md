# Sources

What each Source's adapter reads, how it signs in, what it limits, and what is not done. Facts are marked **documented** (the site's own API help or open source), **observed** (one live answer during the smoke test of this work, up to five requests, never from tests) or **assumed** (nothing published; the safe reading is used and listed in [Open questions](#open-questions)). Adapters live in `apps/api/src/sources`, the search spelling per Source in `packages/query/src/targets`.

`GET /sources` lists all six with `auth` (`none`, `optional`, `required`), `userLabel`, `hint`, `perk`, `capabilities` (what we do through the API today, derived from what each adapter implements and tests) and `supports` (what the Source's own API can do). `comment_read` is the Capability to read comments; `comment` posts one. Every endpoint that takes `source` accepts `danbooru`, `gelbooru`, `e621`, `yandere`, `safebooru` and `konachan`.

## Media

Source media loads from each Source's CDN, in the visitor's browser (ADR 0017). `sourceMedia` in `packages/schemas/src/source.ts` is the one table: hosts, the `referrerpolicy` of an `<img>`, and whether the API relays the files. The web builds the Content-Security-Policy from it and the API checks every fetch against it. Measured in Chrome with a normal UA:

| Source | Media hosts | Referer sent | Relayed |
| --- | --- | --- | --- |
| Danbooru | `*.donmai.us` | `origin` (Cloudflare answers a cross-site request without a Referer with 403) | no |
| e621 | `e621.net`, `*.e621.net` | `origin` (same) | no |
| yande.re | `yande.re`, `*.yande.re` | none (`files.yande.re` redirects a foreign Referer to the post page) | no |
| Safebooru | `safebooru.org`, `*.safebooru.org` | none (works either way) | no |
| Konachan | `konachan.net`, `konachan.com` and their `*.` forms | none (works either way) | no |
| Gelbooru | `gelbooru.com`, `*.gelbooru.com` | n/a: its hotlink guard accepts only a gelbooru.com Referer | yes, `/api/media/relay/...` (signed, ADR 0017) |

A `<video>` cannot set a referrer policy and follows the page's (`strict-origin-when-cross-origin`). Every Source's thumbs, display sizes, posters and video files are the Source's own, at their real sizes; a Source with no sample gives the post page the original.

## Pools, notes, similar posts and reverse image search

Read support per Source. `capabilities` lists `pools`, `notes` and `reverse_search` only where the adapter has the member, and a test fails if one is reported that `supports` does not list. `similar` is ours, so every Source has it.

| Source | Pools | Notes | Similar and more from artist | Reverse search |
| --- | --- | --- | --- | --- |
| Danbooru | yes | yes | yes | IQDB (`iqdb_queries`) |
| e621 | yes | yes | yes | not done (the site has IQDB; SauceNAO only) |
| yande.re, Konachan | yes (no cover in lists) | yes | yes | SauceNAO only |
| Gelbooru, Safebooru | no | no | yes | SauceNAO only |

- Pools (`GET /pools?source=&q=&cursor=&limit=`, `GET /pools/:id`, `GET /pools/:id/posts?cursor=&limit=`). Danbooru and e621: `pools.json` (Danbooru `search[name_contains]`, e621 `search[name_matches]`, both `page`) and `pools/:id.json`, whose `post_ids` hold the whole ordered list (documented for Danbooru at `api:pools`). A page of a Pool asks the Source for `id:1,2,3` and puts the Posts back in Pool order; the cursor moves by position in `post_ids`, so a Post the reader cannot see (banned, gold-only, Safe mode) leaves a gap instead of stalling the walk, and `hidden` counts the ones Safe mode or the Blacklist removed. The cover is the first Post of the Pool, fetched with one id-list request per page of Pools. The `id:` comma list is **assumed** to work on e621 (its search parser descends from Danbooru's); the Danbooru list syntax is documented. Pool lists carry no curator name on Danbooru; e621 gives `creator_name`. Moebooru: `pool.json?query=&page=` and `pool/show.json?id=&page=` (documented in the Moebooru API help; the answer fields are **assumed** from the open source). The site picks the page size, so a `limit` there is ignored, a list page has no cover (a list row holds no Post and a cover would cost a request per Pool; deliberately not done, the detail page of a Pool has its Posts) and `offset` is counted from the Posts already read.
- Gelbooru and Safebooru: DAPI documents `post`, `tag`, `user` and `comment` only, so pools and notes are unsupported with that reason.
- Notes (`GET /posts/:id/notes`). Danbooru `notes.json?search[post_id]=`, e621 `notes.json?search[post_id]=` (empty search answers an object, handled), Moebooru `note.json?post_id=`. The shapes (`x`, `y`, `width`, `height` in pixels of the original image, `body`, `version`, `is_active`) are **assumed** from the open source of each. Percent conversion divides by the Post's own original width and height, cuts a box at the image edge and drops inactive notes, empty ones and ones with no area. A body is returned as plain text with newlines: tags, DText brackets and entities are stripped (so `<script>`, `<img onerror>` and `&lt;script&gt;` carry nothing), and the client must render it as text.
- Similar (`GET /posts/:id/similar`) takes the Post's non-artist, non-meta Tags that are plain search words, ranks them rarest first by the post count the Source gave (unknown last), and asks the normal Posts path for `~a ~b ~c ~d ~e`, so the Query compiler, the cache, Safe mode and the Blacklist apply, and a Source that takes fewer tags gets a smaller basis. Posts are ranked by how many of the basis Tags they share, then score, and the Post itself is left out. `GET /posts/:id/more-from-artist` searches the Post's first artist Tag.
- Reverse search (`GET /posts/:id/reverse-search`). The image is the Post's largest still, resolved by the server from the PostId; a client never supplies a URL. Danbooru: `iqdb_queries.json?search[post_id]=` (the route is in `help:api`; the parameter spelling and the answer `[{score, post}]` are **assumed** from the Danbooru source). SauceNAO (optional, `SAUCENAO_API_KEY`, `SAUCENAO_BASE_URL`): `search.php?output_type=2&db=999&numres=10&hide=<3 in Safe mode, else 0>&url=<image>&api_key=`, documented at `saucenao.com/user.php?page=search-api`. Matches are `{provider, sourceName, url, similarity, thumbnail, width, height}`; only IQDB matches (our own Posts) carry a signed thumbnail. SauceNAO is called with the server's key only, never an Account's Credential, at most 3 in a burst and one per 5 seconds (the free tier allows 6 per 30 seconds and 200 a day), and each answer is cached for a day (by Post, and by Safe mode for SauceNAO). With a key set, `GET /sources` adds `reverse_search` to every Source's `capabilities`. A viewer (the Account, else the client address) gets 12 searches a minute, then `429 too_many_requests` with `retryAfterSeconds`. With neither provider the answer is `422 reverse_search_unavailable`; if one provider fails and the other answers, the answer is partial and `providers` says who answered.
- Download (`GET /posts/:id/download`): the Post's original through the media pipeline (same policy allowlist and no redirects as the video route), `Content-Disposition: attachment; filename="<source>-<id>.<ext>"`, a single `Range` passed through for images and resolved against the known size for videos.

## Common rules

- Every upstream request goes through one client: a per-Source token bucket (Redis, shared across instances), a `User-Agent` (`UPSTREAM_USER_AGENT`), a 10 second timeout. 429, 5xx and transport failures become typed errors (`upstream_rate_limited` with `Retry-After` when given, `upstream_unavailable`, `upstream_timeout`).
- A Source that needs a key and has none answers `428 credentials_required` and sends nothing upstream. Keys come from the visitor's own Credential (see [Credentials](#credentials)) or from the server environment, listed per Source below. Keys are never logged, never cached and never returned.
- Safe mode: the adapter adds the Source's own safe filter, and the service drops anything that is not `g` again, so an unrecognised rating word counts as explicit.
- The Query is compiled per Source (`packages/query`). What a Source cannot evaluate is applied to the fetched Posts; what neither can do is a typed `unsupported_query`. A search that uses more tags than a Source takes keeps the rarest upstream and filters the rest here.
- Tag categories map into five values: artist, copyright, character, general, meta.

| Source | Base URL (env) | Key | Rate limit we apply | Tag limit we assume | Paging |
| --- | --- | --- | --- | --- | --- |
| Danbooru | `danbooru.donmai.us` (`DANBOORU_BASE_URL`) | none | burst 10, 1/s | 2 anonymous (observed) | `b<id>` or page |
| Gelbooru | `gelbooru.com` (`GELBOORU_BASE_URL`) | **required** | burst 3, 1/s (assumed) | 6 (assumed) | `pid`, 20 000 posts deep |
| e621 | `e621.net` (`E621_BASE_URL`) | optional | burst 2, 1/s | 40 (documented) | `b<id>` or page up to 750 |
| yande.re | `yande.re` (`YANDERE_BASE_URL`) | optional | burst 2, 1/s (assumed) | 6 (assumed) | page |
| Safebooru | `safebooru.org` (`SAFEBOORU_BASE_URL`) | none | burst 5, 2/s (assumed) | 6 (assumed) | `pid` |
| Konachan | `konachan.net` (`KONACHAN_BASE_URL`) | optional | burst 2, 1/s (assumed) | 6 (assumed) | page |

The tag limit in the query target is the limit minus the slots Safe mode and `order:` spend upstream (4 for six, 38 for e621), so an assumed limit that is too high costs only a little local filtering.

## Danbooru

- Auth: optional. HTTP Basic `login:api_key`, or `login` and `api_key` parameters (documented, `help:api`). A saved or session key signs reads (the account level's search limits) and every write. There is no server-level Danbooru key. Refused key: 401, which is `forbidden`.
- Supports: favorite, vote, comment, comment_read, notes, pools, similar, reverse_search. We do all of them.
- Aliases and implications (`tagKnowledge`): `tag_aliases.json` and `tag_implications.json` with `search[antecedent_name_comma]=a,b` and `search[status]=active`. **Documented**: Help:String syntax lists `_comma` (splits the field on a comma) for string attributes, the tag alias and implication pages list `antecedent_name` as a string attribute and `status` values `active`, `deleted`, `retired`. The wiki pages do not name `antecedent_name_matches` (only `name_matches`, a wildcard over either side), so the comma form is the exact-name lookup. A test pins the exact query strings.

## Gelbooru

- API: DAPI, `index.php?page=dapi&s=post|tag|comment&q=index&json=1` (documented). Posts: `limit` (we send at most 100; the API errors past 20 000 posts deep, which the cursor respects), `pid` page number, `tags` (anything the site searches), `id`. Tags: `names` (space separated), `name_pattern` (`%` and `_`), `orderby`, `order`. Pools are not in the documented API.
- Auth: **required**, `user_id` and `api_key` query parameters (documented: "required only occasionally, to throttle access"; we treat it as required and answer `credentials_required` without one). Env: `GELBOORU_USER_ID`, `GELBOORU_API_KEY`.
- Answer shape: `{"@attributes":{limit,offset,count},"post":[...]}`, `post` missing when empty (from client libraries and the open DAPI, **not** an official example). `created_at` is `Mon Feb 01 12:00:00 -0600 2021`, parsed by hand. Tag names are HTML-escaped and are decoded.
- Ratings: `general`, `sensitive`, `questionable`, `explicit` map to g, s, q, e. Search spelling is the full word. A set such as `rating:g,s` is sent as `-rating:questionable -rating:explicit` since there is no list syntax. Safe mode adds `-rating:sensitive -rating:questionable -rating:explicit`.
- Categories: type 0 general, 1 artist, 3 copyright, 4 character, 5 metadata map to ours; 2 and 6 (deprecated) read as general. A post lists tag names only, so opening one looks its tags up in one `names` request per 100 tags (at most 200), and the adapter remembers what it learned for later lists. Names the Tag catalog holds are not looked up.
- Search syntax: `-`, `*`, `rating:`, `score:`, `width:`, `height:`, `sort:<field>:<asc|desc>` (documented). `~` "does not work" per the help, so OR is decided here. `favs`, `comments`, `pool`, `type` and `id` are decided here or refused; there is no favorites count in a post.
- Media: `file_url`, `preview_url`, `sample_url` from the post. Hosts `gelbooru.com`, `*.gelbooru.com`. `img3.gelbooru.com` is seen in third-party dumps of API answers (`/images/..` and `/samples/sample_..`); `video-cdn3.gelbooru.com` and other numbered hosts are **assumed**, which the wildcard covers. Its files are relayed (see Media above). The API gives no video size, so a video's size comes from one `HEAD` to the CDN and the post is left out if that fails.
- Tag catalog (**observed** 2026-11 with the server key): `s=tag&json=1` answers `{"@attributes":{limit,offset,count},"tag":[{id,name,count,type,ambiguous}]}` and the same as XML with `xml` children. `count` in the attributes is the whole table (1,492,575 tags, zero-count rows included, so only `count > 0` is kept). `limit` above 100 is ignored. `pid` paging reaches the end (offset 1.49M answered), but the sweep pages by `orderby=id&order=ASC&after_id=<last id>` (an id bound does not shift when a tag is added mid-sweep) and ends on an empty page, which answers `{"@attributes":{...,"count":0}}` with no `tag`. About 15,000 requests per full sweep, which at 1 per second would be four hours of constant traffic, so the sweep is **paced**: bursts of 500 pages (about 8 minutes), an hour's pause give or take 25% between them, resuming from the last tag id (`catalog_sweeps` table), so it takes about a day and a half and starts weekly instead of daily. The catalog fills as it goes (a name not yet in it is looked up as before); stale rows are pruned only when the sweep completes. `POST /catalog/refresh` starts one, or lists the one under way in its response. `CATALOG_SWEEP_PAGES_PER_BURST` and `CATALOG_SWEEP_PAUSE_SECONDS` override the burst and pause. It is signed with the server key only and skipped, with one log line, when `GELBOORU_USER_ID`/`GELBOORU_API_KEY` are missing or refused. Types 2 and 6 are stored as general with `source_category` kept. The sweep is a full rescan each time: the endpoint has no changed-since filter.
- Supports: comment_read, similar (ours). No pools, notes or image search in DAPI. Favorites and votes exist only on the site. Comments are read with `s=comment&q=index&post_id=ID&json=1` (**assumed** JSON answer `{"comment":[{id, post_id, body, creator, created_at}]}`, the shape of the other DAPI lists). DAPI has no write endpoint (documented: the API page lists only read endpoints), so favorite, vote and comment are `unsupported`, with that reason.

## e621

- API: `posts.json`, `posts/ID.json`, `tags.json`, `tags/autocomplete.json` (documented at e621.wiki). We send `v1=true`, the legacy shape the OpenAPI document still describes in full and one live answer matched (**observed**). e621ng's `JsonResponseHelper` says "the legacy API format is opt-in via `?v1=true` until it is removed" (**documented** in the source, no date given), so moving to the default shape (`PostBlueprint`: `files`, `stats`, `has`) is not required today, but is required before that removal. Kept on `v1=true` until then.
- Auth: optional. HTTP Basic `login:api_key` (documented preferred form), accepted only on `.json` calls. Env: `E621_LOGIN`, `E621_API_KEY`. Anonymous readers get `null` file URLs for posts that need a login; those posts are skipped.
- `User-Agent` is mandatory and must be descriptive (a missing one is a 403). The default is `UPSTREAM_USER_AGENT`; set `E621_USER_AGENT` to one that names a contact, as the docs suggest (`Unibooru/0.1 (by yourname on e621)`).
- Rate limit: "a hard limit of 2 requests per second", answered with 503 (documented); writes and some endpoints have 429. Our bucket is burst 2, sustained 1 per second, and 503 and 429 both become `upstream_rate_limited`.
- Search: 40 tags, metatags count (documented). `~`, `-`, `*` (a `~` wildcard is taken literally, so it is decided here), `rating:s|q|e`, `score:`, `id:`, `favcount:`, `width:`, `height:`, `filetype:`, `pool:`, `order:` over id, score, favcount, comment_count, random with `_asc` to reverse. `page=b<id>` pages by id for the default order; `page` is capped at 750 (a 410 beyond it). `limit` max 320. A 422 means a search too complex and is `tag_limit_exceeded`.
- Ratings: s, q, e. There is no general rating: `rating:g` matches nothing.
- Categories (documented codes): 0 general, 1 artist, 2 contributor, 3 copyright, 4 character, 5 species, 6 invalid, 7 meta, 8 lore. Mapping: species and lore read as **general** (they describe what is shown), contributor and invalid as **meta** (they are bookkeeping). The UI therefore cannot tell a species tag from any other general tag.
- Posts carry `fav_count`, score, sources (first http one is `originUrl`), `duration`, `file.size`. Tag counts come from `tags.json?search[name]=a,b` (comma list: **assumed**). Aliases and implications (`tagKnowledge`): `tag_aliases.json` and `tag_implications.json` with `search[antecedent_name]=a,b` and `search[status]=active`, **documented** in e621ng's `TagRelationship.search` (names split at a space or a comma, at most one page of rows; an implication closure is followed three levels, one request per level). A test pins the exact query strings.
- Media: `static1.e621.net` is the only CDN host the docs name; `e621.net` and `*.e621.net` are allowed. A video's sample image is its poster.
- Supports: favorite, vote, comment, comment_read, notes, pools, similar, reverse_search (IQDB). We do all but reverse_search.

## yande.re and Konachan (Moebooru)

- API: `post.json`, `tag.json`, `tag/summary.json` (documented in the Moebooru source, `Post::ApiMethods` and `Tag::ApiMethods`; both sites' help pages only describe the XML names and the suffix rule). `limit` max 100, `page` from 1. A single post is `post.json?tags=id:N`.
- Auth: optional. `login` and `password_hash` query parameters, the hash being SHA1 of the site's salt with the password in it: yande.re `choujin-steiner--PASSWORD--`, Konachan `So-I-Heard-You-Like-Mupkids-?--PASSWORD--` (documented). We keep only the hash. Env: `YANDERE_LOGIN`, `YANDERE_PASSWORD`, `KONACHAN_LOGIN`, `KONACHAN_PASSWORD`. 421 "User throttled" is `upstream_rate_limited`; no number is documented, so the bucket is a guess.
- Konachan: `konachan.net` is the safe site and the default. `KONACHAN_BASE_URL=https://konachan.com` reads the explicit one with the same adapter; both are on the media allowlist.
- Answer shape: a bare array of posts with `created_at` as unix seconds, `file_url`, `sample_url`, `preview_url` (`actual_preview_*` are the real preview size), `rating` s|q|e (**observed** on konachan.net), where `s` (safe) is our `g`: the Source has no sensitive tier. A deleted post has no file URLs and is skipped. Posts have no favorites count and no duration.
- Ratings: `safe`, `questionable`, `explicit` in search (documented), s, q, e in posts. No general rating.
- Categories: a post lists tag names only, and `tag.json?name=` is a LIKE match on a single name. Categories therefore come from `tag/summary.json` (every tag as `<type>`<name>``, aliases after), read once per six hours when a post is opened, kept only for non-general tags. If it fails the post still opens with general tags and the adapter tries again after ten minutes. Types 0, 1, 3, 4 are documented; 5 and 6 (circle, style, faults, depending on the site) are not, and read as general. `getTag` asks for the name ordered by count and takes the exact match among the substring matches.
- Tag counts on a post are not available (no bulk lookup), so they are null; `GET /tags/:name` has them.
- Search (documented in the cheat sheets): `-`, `*`, `id:`, `score:`, `width:`, `height:` with `>`, `>=`, `<`, `<=` and `a..b`, `rating:`, `order:` over `id`, `id_desc`, `score`, `score_asc`. `~` "does not work well with other tags", so it is decided here. Repeating a metatag "will not work".
- Media: `yande.re`, `*.yande.re` (files and previews come from `files.yande.re` and `assets.yande.re`, not checked); `konachan.net`, `*.konachan.net`, `konachan.com`, `*.konachan.com` (**observed**: files at `konachan.net/image`, previews at `konachan.net/data/preview`).
- Supports: favorite, vote, comment, comment_read, notes, pools, similar. We do all but vote, see below.

## Safebooru

- Gelbooru 0.2. Same DAPI parameters as Gelbooru (documented), no key. `limit` hard max 1000 (we send 100).
- Answer shape (**observed**): a bare array of posts, `directory` a number, `hash` the md5, files named by a longer hash, `score` possibly null, `rating` the word `general`, `change` unix seconds instead of `created_at`, `preview_url`, `sample_url` and `file_url` present. Zero results may be an empty body. When a build omits the URLs they are built as `/images|samples|thumbnails/<directory>/[sample_|thumbnail_]<image name>`.
- Tags answer **XML only** (`<tag type count name ambiguous id/>`, observed) and `names` is ignored (observed), while `name=` is an exact filter (observed). So a lookup is one request per tag name. Opening a post looks up at most four tags (those with a qualifier such as `_(series)` first); the rest stay general with no count. Autocomplete uses `name_pattern`, which is **not documented for Safebooru** and may be ignored; the adapter keeps only names that start with the prefix, so the worst case is no suggestions.
- Ratings in posts: general, sensitive, questionable, explicit as on Gelbooru. Safe mode adds `-rating:sensitive -rating:questionable -rating:explicit`. OR is `( a ~ b )` in the help and is decided here.
- Media: `safebooru.org`, `*.safebooru.org`.
- Supports: comment_read and similar (ours), as XML (`<comment id post_id body creator created_at/>`, **assumed** from the 0.2 tag answer being XML only). No write endpoint, so favorite, vote and comment are `unsupported`.

## Credentials

A visitor can give a Source their own key, for this session or, when logged in and the server has `CREDENTIAL_MASTER_KEY`, saved encrypted on the Account (README, "Credentials and write-back").

- `POST /credentials/:source` with `{ user, key, save? }` ("Save & test") makes one authenticated read through the adapter, uncached. A key the Source refuses is `403 forbidden` and nothing is kept; a Source without keys (Danbooru, Safebooru) answers `422 credentials_unsupported`. For yande.re and Konachan the password is hashed on arrival and only the hash is kept.
- An accepted Credential goes to Redis (`credentials:<session id>`, one hash per session with a field per Source) with a sliding TTL of one hour. Every request that uses it pushes the expiry back; a read of `GET /sources` does not.
- The browser holds one cookie, `unibooru_cred`: a random 256 bit id, `HttpOnly`, `SameSite=Strict`, `Path` the API's public path (`/api`), `Secure` when `AUTH_PUBLIC_URL` is https, no `Max-Age`. The API is only ever called from our own pages on the same site, so Strict costs nothing; Lax would be needed only to call the API from another site, which is not supported.
- `GET /sources` carries, on each Source, the visitor's key as `credential: { source, user, storage, expiresAt } | null` (`storage` is `session` or `saved`, the session's first; `expiresAt` is null for a saved key) and, once, `savingEnabled`. It is a private, revalidated answer, since it depends on the cookie. The key is never in any response and `DELETE /credentials/:source` forgets it (`?storage=session|saved|all`). Writes need an `Origin` in the trusted list (the public URL's origin and `CORS_ORIGINS`), the same list Better Auth checks.
- Cache entries and rate limit buckets of a request that carries the visitor's Credential are filed under a hash of it, so what a key unlocks never reaches an anonymous reader, and two keys never share a bucket. Anonymous requests and requests using the server's key share one scope. The "Save & test" call itself uses the shared bucket, since the key is not trusted yet.
- The logger masks `api_key=`, `password_hash=`, `Authorization` values, JSON key fields and our cookie (`apps/api/src/logging`).

## Write-back

Favorites and Votes are saved locally first and pushed by a queued job; comments are sent directly. Every write is signed with the writer's own Credential (never the server's key), is form-encoded with the key in a header or the body (never a URL), goes through the same per-Source rate limit bucket (filed under the writer's key) and carries the same `User-Agent`. Each is built to be repeated: the job pushes what the Account wants now, and the statuses below mean "already so".

| Source | Favorite | Vote | Comment |
| --- | --- | --- | --- |
| Danbooru | `POST /favorites.json` `post_id`; `DELETE /favorites/:post_id.json`. A repeat is 422 on create, 404 on delete (**assumed** from the controllers, which do not check duplicates themselves) | `DELETE /posts/:id/votes.json` first, then `POST /posts/:id/votes.json` `score=1\|-1`; clearing is the delete alone. Delete first because a second vote is refused (**assumed**) | `POST /comments.json` `comment[post_id]`, `comment[body]`; read `GET /comments.json?group_by=comment&search[post_id]=ID` with `only` naming `creator[name]` (**assumed** include syntax) |
| e621 | `POST /favorites.json` `post_id`; `DELETE /favorites/:post_id.json`. A repeat is 422 (documented in the controller as the error path) | `POST /posts/:id/votes.json` `score=1\|-1` with `no_unvote=true` so a repeat stays a vote; `DELETE /posts/:id/votes.json` clears (a repeat is 422) | `POST /comments.json` as Danbooru; read `GET /comments.json?group_by=comment&search[post_id]=ID` (`creator_name`) |
| yande.re, Konachan | `POST /post/vote.json` `id`, `score=3` (the site's favorite); `score=0` removes. A repeat is 423 "Already voted" | **not offered**: Moebooru keeps one score per user and Post and favorites are score 3 of it, so an up-vote would overwrite a favorite. Honest `unsupported` until Votes get their own place | `POST /comment/create.json` `comment[post_id]`, `comment[body]`, with `login` and `password_hash` in the body; read `GET /comment.json?post_id=ID` (**assumed** list shape) |
| Gelbooru, Safebooru | unsupported (no API) | unsupported (no API) | unsupported (no API); comments are read |

A refused key (401, or 403 on Moebooru and e621) is `forbidden` and fails the job at once. Any other refusal is `upstream_rejected` and fails at once, with the Source's own rules as the reason. A throttle (429, or e621's 503, or Moebooru's 421) and 5xx are retried with exponential backoff up to `WRITEBACK_MAX_ATTEMPTS`. None of these write endpoints was called on a live site; the shapes come from the sites' API help and open source, and the tests assert the exact method, path, parameters, auth and `User-Agent` against a local fake.

## Follows

A background job polls each followed search once per `FOLLOW_POLL_INTERVAL_SECONDS` (default 900, jittered by a tenth), however many Accounts follow it: a target is `(Source, normalized Query)`, and two Accounts typing the same search in a different order or case share one. A poll reads the newest page (up to three while catching up after a gap) through the adapter and so through that Source's rate limit. Polling uses no Account's Credential, so what it finds is the same for everyone: anonymous, or the operator's server key where one is set. A Source that wants a key and has none on the server marks the target `needs_credentials`; its Follows say so, and a Follow never spends someone's key.

Posts are polled with Safe mode off and filtered per Account when the feed is read, since the same stored Post serves Accounts that differ in Safe mode and Blacklist. The first finished poll is the baseline: the Posts it finds are in the feed but not new. A Follow made after the baseline is new only for Posts above the high-water mark of that moment. A failed poll backs off (`FOLLOW_BACKOFF_SECONDS`, doubling, capped at the interval) and reads `failed` after `FOLLOW_FAILED_AFTER` in a row, while still being retried. A Query the Source cannot take is refused when the Follow is made. A followed search with an `order:` other than newest is polled for what the Source returns first; "new" there means a higher Post id than the baseline, not a higher rank.

## Rate limits and User-Agent

Only e621 publishes numbers. Every other bucket is a deliberately slow guess and lives next to its adapter (`*_BUCKET`); `ALLOW_FAKE_UPSTREAM` multiplies all of them by 100 for a local fake upstream only. The `User-Agent` is the same for every Source except e621 (`E621_USER_AGENT`) and Danbooru (`DANBOORU_USER_AGENT`).

## Local fakes

`apps/api/test/fake-boorus.ts` serves one synthetic dataset in each family's answer shape, with each site's own search spelling, for the adapter, contract and API tests (`apps/api/src/sources/multi-source.e2e.test.ts`). The Gelbooru, e621 and Moebooru shapes follow the documents and open source above; the Safebooru shape follows one observed answer. Nothing in the fakes was recorded wholesale, and no test reaches a real site.

## Open questions

Each has the safe behaviour in place and should be checked when a key or a free hour allows.

- Gelbooru: real tag limit for a keyed reader, whether `id:` works as a search term, `rating:general|sensitive` spellings in search, the CDN host names, rate limits, and whether JSON tag answers need the `names` lookup as documented.
- e621: move from `v1=true` to the default shape (`files`, `stats`) before the legacy one is removed (not yet, see above); `search[name]` taking a comma list.
- Moebooru: no alias or implication lookup. Its `tag_alias` and `tag_implication` routes are paginated (20 a page) `LIKE` searches meant for the site's pages, with no exact or bulk name filter, so one lookup per tag would cost a request each. `tag/summary.json` lists each tag's aliases after its name and could feed `tagKnowledge` for free once it is loaded; not done, since the summary is only read when a post is opened. The real tag limit and throttle; meaning of type codes 5 and 6 per site; poster quality for video posts (only the small preview is used); whether `tag/summary.json` is worth its size on yande.re (it is read once per six hours and only non-general tags are kept).
- Safebooru: rating spellings in search, `pid` being zero based (assumed from Gelbooru), autocomplete, whether videos exist at all (the HEAD sizing path is shared with Gelbooru).
- A key refused by a Source is `forbidden`; whether each site answers 401, 403 or a 200 with an error body for a bad key is not documented.
- A write job holds the session id of the visitor's ephemeral Credential, so a session key signs a push only while it lives; a lapsed one ends the push as `needs_credentials`. A saved key the Source later revokes makes reads of that Source answer `forbidden` until it is forgotten; falling back to anonymous reads for it is a follow-up.
- Per-credential rate buckets multiply the request rate one server IP sends to a Source by the number of connected keys; a global ceiling per Source on top of them is a follow-up.
- Media the API streams (the Gelbooru relay, downloads) is fetched without the viewer's Credential: the relay address is signed and looks up no Post. The browser's own loads from a Source's CDN carry no Credential either.
