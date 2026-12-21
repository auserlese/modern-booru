import { useEffect } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";

import { m } from "~/shared/i18n";
import { isDomMutationError, reloadOnce } from "~/shared/lib/dom-mutation-error";
import { ErrorState } from "~/shared/ui/components/ErrorState";

/** What every route falls back to. A DOM mutation error (page translation) reloads the page once; anything else shows the sentence and a reload button. */
export function RootError() {
  const error = useRouteError();
  const domMutation = isDomMutationError(error);

  useEffect(() => {
    if (domMutation) {
      reloadOnce();
    }
  }, [domMutation]);

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <ErrorState
        error={error}
        message={
          isRouteErrorResponse(error) && error.status === 404 ? m.error_page_not_found() : undefined
        }
        sourceName={m.app_name()}
        onRetry={() => window.location.reload()}
        retryLabel={m.error_reload()}
      />
    </main>
  );
}
