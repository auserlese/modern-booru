# Pages are rendered on the server

Unibooru is a public site, so a search engine or a link preview has to find the page in the HTML it is given, not after a script ran. React Router runs in framework mode with `ssr: true`: every document request is rendered by a Node server (`react-router-serve`, the `ssr` container) and hydrated in the browser. Behind it the stack is unchanged: nginx still owns the one origin, `/api` and `/img`.

## Decisions

- **Titles.** Every route exports `meta`; `pageTitle` writes "Page | Unibooru" and the root's is the bare name. Browse is "Browse | Unibooru", or "<search> | Browse | Unibooru" for a search. A Post is "<character> by <artist> | Unibooru" and carries an `og:image`. Pages that belong to one visitor (log in, settings, Following, For You, Collections) are `noindex`.
- **Data.** Browse, a Post and the shell (`/me`, the Source list) are fetched by server loaders into a per-request TanStack Query cache and dehydrated into the page; one `HydrationBoundary` at the root hydrates whatever the matched routes returned. Each has a `clientLoader` returning nothing, so after the first load the browser asks the API itself, as before, and a navigation never waits on the server.
- **The visitor's session.** The server calls the API at `API_INTERNAL_URL` and forwards the request's `Cookie` and `X-Forwarded-For` (an `AsyncLocalStorage` set by a root `middleware`), so the HTML shows what that visitor would see, Safe mode included. A page is therefore `Cache-Control: private` and `Vary: Cookie`; no shared cache may keep it.
- **Content-Security-Policy.** A script-hash file written at build time cannot cover the router's inline scripts any more, so the server builds the header per response: one nonce per response on every inline script (the router's and the theme script), with `'strict-dynamic'` so the scripts they load need no allowlist (https://web.dev/articles/strict-csp). Inline style attributes are allowed (`style-src-attr`), because the grid's tile offsets are rendered into the markup.
- **The grid.** Its layout is measured in the browser. The server lays it out for 1280px and hides it (`visibility: hidden`) until hydration measured the real width, so a phone never paints a desktop layout. A crawler still reads the tiles and their links.
- **`/` and the remembered Source.** The server redirects `/` using a cookie (`unibooru_source`) the browser mirrors from its local storage, since local storage is not in the request.
- **Browser-only state stays in the browser.** Theme, density, blacklist and the like are read after hydration; the first render uses the same defaults as the server (`getServerSnapshot`).

## Consequences

One more container to run and monitor, about 170 MB of production `node_modules`, and a rule for new code: nothing at render time may touch `window`, `document`, `matchMedia` or `localStorage` without a server snapshot or an effect. The SPA's `index.html` is gone, so nothing may rely on nginx falling back to it.
