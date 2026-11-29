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
What an Account's Favorites and Votes say about it, per Tag: a Favorite counts +2, an up Vote +1, a down Vote -2 (unless its reason is "low quality", which counts 0). Older ratings count less. It lives in our database only and never goes upstream except as tag names in searches. Each rating keeps the Post's tags as they were when the Account acted.
_Avoid_: Recommendation profile, preferences (that word is display settings)

**For You**:
A feed of Posts from every Source ranked by Taste, each with the tags that put it there. A few slots are exploration picks outside the Account's strongest tags. Needs an Account and at least five liked Posts.
_Avoid_: Recommendations, discover

**Follow**:
A tag or a saved Query the user watches per Source. A background job polls for new Posts and feeds the Following tab.

**SavedSearch**:
A named Query for one Source.

**Blacklist**:
Tags hidden or blurred, per Source, with an optional "all Sources" flag.

**Safe mode**:
Backend-enforced: restricts every Query to safe ratings unless the Account turned it off after confirming adulthood.

### Media

**Rendition**:
A resized image served through imagor under a signed URL. Videos are streamed through the API with range requests instead.
