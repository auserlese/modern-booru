import { redirect, type LoaderFunctionArgs } from "react-router";

import { browseHref, DEFAULT_SOURCE } from "~/shared/lib/routes";
import { lastSource } from "~/shared/storage";

export function clientLoader({ request }: LoaderFunctionArgs) {
  const { search } = new URL(request.url);
  const home = browseHref({ source: lastSource.read() ?? DEFAULT_SOURCE });

  return redirect(`${home}${search}`);
}

export default function Home() {
  return null;
}
