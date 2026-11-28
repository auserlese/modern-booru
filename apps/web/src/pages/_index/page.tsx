import { redirect, type LoaderFunctionArgs } from "react-router";

import { browseHref, DEFAULT_SOURCE } from "~/shared/lib/routes";
import { lastSource } from "~/shared/storage";

/** The plain address has no page of its own: it opens the grid of the Source the visitor last used, else the default. */
// The route module also exports its loader, which Fast Refresh does not treat as a component.
// oxlint-disable-next-line react/only-export-components
export function clientLoader({ request }: LoaderFunctionArgs) {
  const { search } = new URL(request.url);
  const home = browseHref({ source: lastSource.read() ?? DEFAULT_SOURCE });

  return redirect(`${home}${search}`);
}

export default function Home() {
  return null;
}
