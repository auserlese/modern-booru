const XML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char);
}

/** Pages that never change with the data: the ones every visitor sees the same and a search engine may list. */
export const STATIC_PUBLIC_PATHS = ["/about", "/auth/login", "/auth/register", "/terms", "/rules"] as const;

/** The address people open, without a trailing slash: `SITE_URL`, else the origin of `AUTH_PUBLIC_URL` (the API's address minus `/api`), else the request's own. */
export function siteOrigin(request: Request, env: Record<string, string | undefined> = process.env): string {
  const configured = env.SITE_URL ?? env.AUTH_PUBLIC_URL;

  if (configured) {
    return new URL(configured).origin;
  }

  return new URL(request.url).origin;
}

/** The `<urlset>` of the Sitemaps protocol for the given paths, each made absolute against `origin`. */
export function buildSitemap(origin: string, paths: readonly string[]): string {
  const entries = paths.map((path) => `  <url><loc>${escapeXml(new URL(path, origin).href)}</loc></url>`).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}
