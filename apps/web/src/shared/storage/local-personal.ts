import { zCreateBlacklistEntryDto } from "@nocturne/api-client";
import { z } from "zod";

import { createJsonStore } from "./json-store";

const NO_POSTS: readonly string[] = [];

const favoritesStore = createJsonStore("nocturne:favorites", z.array(z.string()));

/** Posts an anonymous visitor hearted, newest last. Offered for import at the first login. */
export const localFavorites = {
  read: (): readonly string[] => favoritesStore.read() ?? NO_POSTS,
  empty: NO_POSTS,
  subscribe: favoritesStore.subscribe,
  add(postId: string) {
    const current = favoritesStore.read() ?? [];

    if (!current.includes(postId)) {
      favoritesStore.write([...current, postId]);
    }
  },
  remove(postId: string) {
    favoritesStore.write((favoritesStore.read() ?? []).filter((id) => id !== postId));
  },
  clear: favoritesStore.remove,
};

export type LocalBlacklistEntry = z.output<typeof zCreateBlacklistEntryDto>;

const NO_ENTRIES: readonly LocalBlacklistEntry[] = [];

const blacklistStore = createJsonStore(
  "nocturne:blacklist",
  z.array(zCreateBlacklistEntryDto)
);

/** An anonymous visitor's Blacklist, applied in the browser. Entries are Queries, like the Account's. */
export const localBlacklist = {
  read: (): readonly LocalBlacklistEntry[] => blacklistStore.read() ?? NO_ENTRIES,
  empty: NO_ENTRIES,
  subscribe: blacklistStore.subscribe,
  add(entry: LocalBlacklistEntry) {
    const current = blacklistStore.read() ?? [];

    if (!current.some((item) => item.term === entry.term && item.source === entry.source)) {
      blacklistStore.write([...current, entry]);
    }
  },
  remove(entry: LocalBlacklistEntry) {
    blacklistStore.write(
      (blacklistStore.read() ?? []).filter(
        (item) => !(item.term === entry.term && item.source === entry.source)
      )
    );
  },
  clear: blacklistStore.remove,
};

const decidedStore = createJsonStore("nocturne:import-decided", z.array(z.string()));

/** Accounts for which the browser already answered the import offer (imported, or declined), so it asks once. */
export const importDecisions = {
  has: (accountId: string) => (decidedStore.read() ?? []).includes(accountId),
  mark(accountId: string) {
    const current = decidedStore.read() ?? [];

    if (!current.includes(accountId)) {
      decidedStore.write([...current, accountId]);
    }
  },
};

const railStore = createJsonStore("nocturne:rail", z.boolean());

/** Whether the browse rail was opened (true) or closed (false) on purpose; null follows the screen size. */
export const railPreference = {
  read: () => railStore.read(),
  subscribe: railStore.subscribe,
  write: railStore.write,
};
