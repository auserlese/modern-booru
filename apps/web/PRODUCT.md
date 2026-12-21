# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who browse image boards daily and want one place to do it. Two audiences carry equal weight: the self-hoster who runs their own instance as a personal front end, and the people who use an instance someone else hosts. Both search, collect and follow across several boards, often in long sessions, on desktop and phone.

## Product Purpose

Unibooru is a booru browser. It reads posts from several image boards (Danbooru, Gelbooru, e621, yande.re, Safebooru, Konachan) through one backend, so users search, collect and follow across all of them from one interface. Success is that a user never has to learn each board's quirks to find, keep and revisit what they like.

## Positioning

A mix of three claims, led by the first:

1. One interface across every board: one query language (with a raw mode for each board's own syntax), and one set of collections, follows and favorites.
2. A taste-driven For You feed, learned per Source from favorites and votes, with history import.
3. Safe by construction and self-hosted: safe mode enforced on the server, keys encrypted on the operator's own machine, no third-party service involved.

## Operating Context

Served by a self-hostable stack (API, Postgres, Redis, imagor and S3 for storyboard sprites). Media loads from each Source's CDN (Gelbooru's through the instance's signed relay), so a Source sees the visitor's address. Users sign in with an Account, then bring a per-Source key, either ephemeral for the session or saved encrypted. Favorites and votes are saved locally first and pushed to the Source in the background when a key and the Capability exist.

## Capabilities and Constraints

- Vocabulary is fixed in `CONTEXT.md` (Source, Capability, Post, Tag, Collection, Taste, Credential...). UI copy follows it.
- A Source's missing Capability is disabled in the UI with an explanation, never hidden.
- Posts are identified by composite ids such as `danbooru:123`.
- Code and UI strings are English-first with i18n (Paraglide); themes and preferences are decided separately (ADR 0010).
- Decisions live in `docs/adr`. The Claude Design project "Unibooru" is a visual reference only.
- Undecided: whether a light theme ships, and the production hosting model beyond self-hosting.

## Brand Commitments

The name is Unibooru. No logo, voice guide or palette has been declared binding in this record; the incumbent implementation is the visual authority until a redesign says otherwise.

## Evidence on Hand

Real content comes from live boards through the API, and a fake Danbooru serves recorded fixtures for offline development. There is no testimonial, customer, benchmark or usage data; future work must not invent any.

## Product Principles

- One mental model across boards: differences between Sources are explained, not exposed as separate UIs.
- Safe mode is never weakened by any UI path; the server decides.
- Keyboard-first: browsing, voting and favoriting work without a mouse.
- The user's keys and taste stay on their own instance and are never shown or sent beyond what the feature needs.
- The grid and the viewer come first, and surrounding controls stay out of the way.

## Accessibility & Inclusion

Meet WCAG 2.2 AA on every screen: contrast, visible focus, keyboard operation and target size. Keyboard-first browsing is a product requirement, not an enhancement.
