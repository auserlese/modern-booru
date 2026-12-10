import { zListSourcesResponse } from "@unibooru/api-client";
import type { LoaderFunctionArgs } from "react-router";

import { http, request } from "~/shared/api";
import { browseHref, DEFAULT_SOURCE } from "~/shared/lib/routes";
import { buildSitemap, siteOrigin, STATIC_PUBLIC_PATHS } from "~/shared/lib/sitemap";

/** Every page a search engine may list: the fixed ones and one browse page per Source the API serves right now, so a Source that is added or retired shows up or drops out with no deploy. */
export async function loader({ request: incoming }: LoaderFunctionArgs) {
  const { items } = await request(zListSourcesResponse, http.get("/sources"));
  const body = buildSitemap(siteOrigin(incoming), [
    "/",
    ...STATIC_PUBLIC_PATHS,
    // The default Source's browse page is `/` itself, so it is listed once, as the home page.
    ...items.map((source) => browseHref({ source: source.id })).filter((path) => path !== `/${DEFAULT_SOURCE}`),
  ]);

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
