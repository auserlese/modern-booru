import { dehydrate, type QueryClient } from "@tanstack/react-query";
import { data, type LoaderFunctionArgs } from "react-router";

import { getQueryClient, type Prefetched } from "~/shared/api";

import { loadAbility } from "./queries";
import { type AdminSectionId, sectionById } from "./sections";

type RouteArgs = Pick<LoaderFunctionArgs, "params" | "request">;

async function prepare(
  client: QueryClient,
  section: AdminSectionId,
  preload: (client: QueryClient, args: RouteArgs) => Promise<unknown>,
  args: RouteArgs
): Promise<boolean> {
  const { action, subject } = sectionById(section);
  const ability = await loadAbility(client);

  if (!ability.can(action, subject)) {
    return false;
  }

  try {
    await preload(client, args);
  } catch {
    // Left to the page, which shows the error and a retry.
  }

  return true;
}

/**
 * The loaders of one Admin section. The server prefetches `/me` and, when its rules open the section, the section's
 * data, so a permitted admin gets a filled page; anyone else gets the 403 page with a 403 status.
 */
export function adminRoute(
  section: AdminSectionId,
  preload: (client: QueryClient, args: RouteArgs) => Promise<unknown> = async () => {}
) {
  return {
    loader: async (args: RouteArgs) => {
      const client = getQueryClient();
      const allowed = await prepare(client, section, preload, args);
      const body: Prefetched = { dehydrated: dehydrate(client) };

      return allowed ? body : data(body, { status: 403 });
    },
    clientLoader: (args: RouteArgs): null => {
      void prepare(getQueryClient(), section, preload, args);

      return null;
    },
  };
}
