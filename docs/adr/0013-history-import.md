# The history import reads the Account's own Favorites and Votes as a paced, resumable job

For You learns only from what an Account rated here (ADR 0012), so a new Account starts empty even when it has years of Favorites on a Source. The import brings them in once and keeps them in step.

**What it reads.** Each adapter that can lists the searches that return its signed-in user's own history: Danbooru `ordfav:`, `upvote:` and `downvote:`; e621 `fav:`, `votedup:` and `voteddown:`; Moebooru `vote:3:` (favorites only, since a favorite is score 3 of the one vote it keeps). Gelbooru's API has no favorites and Safebooru has no accounts. The searches return whole Posts, so one request gives both the ratings and the tags Taste needs.

**Where it lands.** Rows in `post_actions` with `origin = import`, already synced, so the write-back job never pushes them back. Favorites are also added to the Favorites Collection. A rating the Account already has here keeps what it is, and an imported rating changed here and not yet pushed is left alone.

**Pacing.** One page per step, at half of the Source's per-key refill rate (`registry.bucket`), with each wait strayed by up to a quarter either way. At that rate the limiter never has to make the job wait, so it never drains the bucket the person browses with. When the Source answers 429, the job waits what Retry-After asked plus jitter, and the UI shows the countdown. An outage waits a minute. A missing or refused key stops the job with the reason.

**Resuming and deletions.** `history_imports` holds the kind and cursor of the current pass and `next_run_at`, which is also the lease a worker takes. A BullMQ tick every second steps what is due, so a crash or a restart carries on from the last page. Every imported row records when a pass last saw it. A finished pass removes the imported rows it did not see, which is how removals on the Source come through. Danbooru deletes a favorite outright and keeps no date on it, so a full pass is the only way to see removals.

**Live updates.** A page never polls. One server-sent event stream per signed-in Account (`GET /events`) carries the whole `history` status whenever an import changes and a bare `taste` whenever the Account's Favorites or Votes do, so the import step moves and the tags For You learned re-rank as pages land and as ratings change. Events go over Redis pub/sub, because the step usually runs in a worker process and the stream is held by the API; a dropped stream reconnects and the page reads its state again, which covers what it missed. The proxy in front of the API must not buffer `text/event-stream`.

**Forgetting the key.** The import is a sync of the Account's own account on the Source, so it ends when the Account is unsynced. Forgetting the saved Credential (`DELETE /credentials/:source`, not the session key alone) cancels the import: it deletes the `history_imports` row and every `origin = import` rating for that Source, and takes the imported Posts out of the Favorites Collection. What the Account did here is never touched. Setting the key up again and importing brings the Source's current history back.

**Not done.** Imports need a key saved on the Account, because the job outlives the session. Each pass reads everything again. An id-only pass would be cheaper on Danbooru, but it would need a second request per page for the tags.
