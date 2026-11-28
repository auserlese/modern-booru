import { Outlet, redirect, type LoaderFunctionArgs } from "react-router";

import { isSourceId } from "~/shared/lib/routes";

/** A Source in the address must be one the API knows; anything else goes home, which remembers the last one. */
// The route module also exports its loader, which Fast Refresh does not treat as a component.
// oxlint-disable-next-line react/only-export-components
export function clientLoader({ params }: LoaderFunctionArgs) {
  if (!isSourceId(params.source)) {
    return redirect("/");
  }

  return null;
}

/** The layout every Source-scoped page renders under; the Source itself is validated by the loader. */
export default function SourceLayout() {
  return <Outlet />;
}
