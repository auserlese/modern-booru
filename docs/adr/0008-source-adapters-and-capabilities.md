# One adapter per Source, behaviour declared as Capabilities

Each Source implements one `SourceAdapter` interface mapping to the normalized Post/Tag/Pool/Comment models. An adapter declares its Capabilities; the API returns them and the web app renders actions from that list, disabled with an explanatory tooltip when unsupported. Order of delivery: Danbooru first (no key needed), then Gelbooru, e621, yande.re, Safebooru, Konachan. Writes (favorite, vote, comment) are local-first and pushed by a queued job; a failed push shows a "not synced" marker.

## Notes from implementation
The Source descriptor has two lists: `supports` (what the Source's API can do) and `capabilities` (what we implement now). A contract test asserts `capabilities` never exceeds `supports`. `GET /sources` adds `reverse_search` for every Source when a SauceNAO key is configured. Gelbooru and Safebooru are read-only with no documented pools or notes endpoints; yande.re and Konachan offer favorite but not vote because a favorite is vote score 3. Details per Source are in `docs/sources.md`.
