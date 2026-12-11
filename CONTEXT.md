# Unibooru

A booru browser. It reads posts from several image-board sites through one backend, so the user searches, collects and follows across all of them from one interface. The Claude Design project "Unibooru" is a visual reference only; no technical decision comes from it.

## Language

### Upstream

**Source**:
One booru site the backend can read from (Danbooru, Gelbooru, e621, yande.re, Safebooru, Konachan). Each has an adapter.
_Avoid_: Provider, site, booru, backend

**Capability**:
One thing a Source can do (favorite, vote, comment, notes, pools, similar, reverse search). The API reports them per Source; the UI disables, never hides, what a Source cannot do, and explains why.
_Avoid_: Feature flag, permission

**Post**:
One image, gif or video on a Source. Identified everywhere by a composite id such as `danbooru:123`.
_Avoid_: Image, item, entry

**Tag**:
A label on a Post, in one TagCategory. Underscores are spaces. Aliases and implications come from the Source.
_Avoid_: Keyword

**TagCategory**:
artist, character, copyright, meta or general.

**Alias**:
A tag name a Source replaced with another. Posts never carry the old form.
_Avoid_: Rename, synonym

**Implication**:
A rule that every Post carrying one tag also carries another; the Post carries both.
_Avoid_: Hierarchy, inheritance

**Tag catalog**:
Our own copy of the tags a Source publishes: category, how many Posts carry each one, and its aliases and implications. Read for display and ranking, never written back.
_Avoid_: Tag index, tag mirror, tag database

**Catalog refresh**:
The daily job that copies a Source's tags, counts and relations into the Tag catalog. Resumable, paced under the Source's rate limit, never writing to the Source. A Source whose full sweep is long (Gelbooru) is refreshed weekly, in bursts with a pause between them, and keeps its place across restarts.
_Avoid_: Tag sync, backfill

**Pool**:
An ordered set of Posts curated on a Source. Read-only for us.
_Avoid_: Album, series

### Searching

**Query**:
What the user searches with: tags, `-` exclusion, `~` OR groups, wildcards and metatags (`score:>50`, `order:favs`). By default we parse it ourselves and compile it per Source; in raw mode it passes to the Source untouched.
_Avoid_: Filter, search string

**Raw mode**:
A per-user setting that sends the Query in the Source's own syntax without our parsing, for power users.

### Accounts

**Account**:
A Unibooru user (username, email, password). Not an account on a Source.
_Avoid_: Profile, login

**Credential**:
A user's key for one Source. Saved Credentials are stored encrypted in Postgres. Ephemeral Credentials live in Redis behind an opaque httpOnly cookie, with a short sliding TTL, and are never persisted.
_Avoid_: API key (in prose about our domain), token

**Preferences**:
Display settings (theme, density, safe mode, hover peek...). Global per Account; kept in the browser for anonymous users.

### Personal data

**Collection**:
A named list of Posts, possibly from several Sources. Items keep a reference and a small snapshot. "Favorites" is a Collection that also pushes to the Source when it can.
_Avoid_: Folder, album, board

**Favorite / Vote**:
Actions on a Post. Saved locally first, then pushed to the Source by a background job when a Credential and the Capability exist.

**Taste**:
What an Account's Favorites and Votes on one Source say about it, per Tag: a Favorite counts +2, an up Vote +1, a down Vote -2 (unless its reason is "low quality", which counts 0). Older ratings count less. It lives in our database only and never goes upstream except as tag names in searches. Each rating keeps the Post's tags as they were when the Account acted. Each Source has its own Taste: what an Account likes on one says nothing about another.
_Avoid_: Recommendation profile, preferences (that word is display settings)

**For You**:
A feed of Posts from every Source ranked by Taste, each with the tags that put it there. A few slots are exploration picks outside the Account's strongest tags. Needs an Account and at least five liked Posts on the Source being read.
_Avoid_: Recommendations, discover

**Taste context**:
A character, or else a copyright, the Account liked on at least five Posts on one Source and that has a Baseline. Taste scores a Post against its context's own Posts. A tag counts for what the Account likes beyond what that character or copyright usually carries, so a design (`dog_ears` on a character who has them) is not read as a taste. A Post's context is the character on it with the most liked Posts, or else the copyright with the most.
_Avoid_: Context (alone, it also means a request's context in the code), theme

**Baseline**:
How common each tag is on a Taste context's own Posts on one Source, taken as the share of the first 100 Posts of a plain search for the tag. Cached for 7 days per Source and Safe mode, and read by a background fill that For You never waits for. A Taste context has none until the fill has read it.

**Seen**:
A served For You Post of which the reader had at least half in view for one second. The web reports it in batches. It is not the same as served, and not the same as rated. It is recorded for later use, since a seen and unrated Post can lower its tags, which is off for now.
_Avoid_: Viewed, impression

**History import**:
Bringing an Account's own Favorites and Votes in from a Source with its saved Credential, so For You knows its taste from the start. It runs in the background, paced under the Source's rate limit, and keeps in sync every 6 hours unless turned off. What it brings in is marked as imported: a later pass removes what the Source no longer has, and cancelling it or forgetting the saved Credential removes all of it, since the Account is no longer synced with that Source. It never changes what the Account did here, and nothing is written to the Source.
_Avoid_: Sync (alone), backfill

**Follow**:
A tag or a saved Query the user watches per Source. A background job polls for new Posts and feeds the Following tab.

**SavedSearch**:
A named Query for one Source.

**Blacklist**:
Tags hidden or blurred, per Source, with an optional "all Sources" flag.

**Safe mode**:
Backend-enforced: restricts every Query to the general rating (`g`) unless the Account turned it off after confirming adulthood.

### Media

**Relay**:
The API's signed address (`/api/media/relay/<source>/<signature>/<target>`) for a Source's file when its CDN refuses a browser (Gelbooru), streamed with Range. Only the API makes the address; it looks up no Post.

**Rendition**:
One of a Post's own files on its Source's CDN at its real size: URL, width and height, listed ascending as `thumb`, `display` and `poster`. Nothing is resized by us, and the browser loads it from the CDN directly (ADR 0017). A video Post carries its file's URL instead and plays it from there.

**Storyboard**:
One sprite image of evenly spaced frames of a video, built once by the API and kept in our own S3 store, served through imagor under a signed URL. The seek bar shows the frame under the pointer from it. It is `pending` while it builds and `unavailable` when it cannot be, and the player then falls back to a live preview.
