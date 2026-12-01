import { AsyncLocalStorage } from "node:async_hooks";

import { registerServerRequestContext } from "~/shared/api/server-transport";

type RequestContext = { cookie: string | null; forwardedFor: string | null };

const storage = new AsyncLocalStorage<RequestContext>();

registerServerRequestContext(() => storage.getStore());

/** Runs loaders and the render with the visitor's cookie and address in reach of the API client. */
export function withRequestContext<T>(request: Request, run: () => Promise<T>): Promise<T> {
  return storage.run(
    {
      cookie: request.headers.get("cookie"),
      forwardedFor: request.headers.get("x-forwarded-for"),
    },
    run
  );
}
