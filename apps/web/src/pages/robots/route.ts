import type { LoaderFunctionArgs } from "react-router";

import { siteOrigin } from "~/shared/lib/sitemap";

const RULES = `User-agent: *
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

/** Crawl rules per RFC 9309: public browse and post pages stay open, account pages and the API stay out. The sitemap is named so crawlers find it without being told. */
export function loader({ request }: LoaderFunctionArgs) {
  const sitemap = new URL("/sitemap.xml", siteOrigin(request)).href;

  return new Response(`${RULES}\nSitemap: ${sitemap}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
