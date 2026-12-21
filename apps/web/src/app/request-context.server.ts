import { AsyncLocalStorage } from "node:async_hooks";

import {
  registerServerRequestContext,
  type ServerRequestContext,
} from "~/shared/api/server-transport";

import { posthogConfig } from "./lib/posthog-config.server";
import { readPostHogIdentity } from "./lib/posthog-cookie.server";

const storage = new AsyncLocalStorage<ServerRequestContext>();

registerServerRequestContext(() => storage.getStore());

/** Runs loaders and the render with the visitor's cookie, address and PostHog identity in reach of the API client. */
export function withRequestContext<T>(request: Request, run: () => Promise<T>): Promise<T> {
  const cookie = request.headers.get("cookie");

  return storage.run(
    {
      cookie,
      forwardedFor: request.headers.get("x-forwarded-for"),
      posthog: posthogConfig ? readPostHogIdentity(cookie, posthogConfig.token) : null,
    },
    run
  );
}
