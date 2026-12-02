import { zImportLocalDataResponse } from "@unibooru/api-client";
import { useMutation } from "@tanstack/react-query";

import { http, request } from "~/shared/api";

const BATCH = 50;

type LocalEntry = { term: string; source: string | null };

export type ImportLocalInput = { favorites: readonly string[]; blacklist: readonly LocalEntry[] };

/** Sends the browser's favorites in batches, one after another within the API rate limit; the Blacklist rides with the first. */
export const useImportLocal = () =>
  useMutation({
    mutationFn: async ({ favorites, blacklist }: ImportLocalInput) => {
      let added = 0;
      let skipped = 0;

      for (let at = 0; at < Math.max(favorites.length, 1); at += BATCH) {
        // eslint-disable-next-line no-await-in-loop -- batches go one after another, within the API rate limit
        const result = await request(
          zImportLocalDataResponse,
          http
            .url("/import/local")
            .json({ favorites: favorites.slice(at, at + BATCH), blacklist: at === 0 ? blacklist : [] })
            .post()
        );

        added += result.favoritesAdded + result.blacklistAdded;
        skipped += result.favoritesSkipped + result.blacklistSkipped;
      }

      return { added, skipped };
    },
  });
