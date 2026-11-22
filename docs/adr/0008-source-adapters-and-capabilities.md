# One adapter per Source, behaviour declared as Capabilities

Each Source implements one `SourceAdapter` interface mapping to the normalized Post/Tag/Pool/Comment models. An adapter declares its Capabilities; the API returns them and the web app renders actions from that list, disabled with an explanatory tooltip when unsupported. Order of delivery: Danbooru first (no key needed), then Gelbooru, e621, yande.re, Safebooru, Konachan. Writes (favorite, vote, comment) are local-first and pushed by a queued job; a failed push shows a "not synced" marker.
