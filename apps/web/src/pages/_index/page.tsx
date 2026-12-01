import { redirect, type ClientLoaderFunctionArgs, type LoaderFunctionArgs } from "react-router";

import type { SourceId } from "~/shared/api";
import { browseHref, DEFAULT_SOURCE } from "~/shared/lib/routes";
import { readSourceCookie } from "~/shared/lib/source-cookie";
import { lastSource } from "~/shared/storage";

function toBrowse(url: string, source: SourceId) {
  const { search } = new URL(url);

  return redirect(`${browseHref({ source })}${search}`);
}

export function loader({ request }: LoaderFunctionArgs) {
  return toBrowse(request.url, readSourceCookie(request.headers.get("cookie")) ?? DEFAULT_SOURCE);
}

export function clientLoader({ request }: ClientLoaderFunctionArgs) {
  return toBrowse(request.url, lastSource.read() ?? DEFAULT_SOURCE);
}

export default function Home() {
  return null;
}
