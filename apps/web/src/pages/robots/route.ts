const ROBOTS = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /img/
Disallow: /auth/
Disallow: /login
Disallow: /register
Disallow: /settings
Disallow: /following
Disallow: /collections
Disallow: /*/for-you
`;

/** Crawl rules per RFC 9309: public browse and post pages stay open, account pages and the API stay out. No sitemap exists yet, so none is named. */
export function loader() {
  return new Response(ROBOTS, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
