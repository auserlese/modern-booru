import { useMemo, useSyncExternalStore } from "react";

import { useAccount, usePreferences } from "~/entities/account";
import { applyLocalBlacklist } from "~/entities/blacklist";
import type { PostCard, PostPage, SourceId } from "~/shared/api";
import { localBlacklist } from "~/shared/storage";

/**
 * The Posts of the loaded pages as the viewer's Blacklist leaves them. For an Account the API already did it
 * (each page says how many it hid); for a visitor the browser applies the local entries.
 */
export function useBlacklistFilter(
  pages: readonly Pick<PostPage, "items" | "hidden">[] | undefined,
  source: SourceId
): { posts: PostCard[]; hidden: number } {
  const { account } = useAccount();
  const { preferences } = usePreferences();
  const entries = useSyncExternalStore(
    localBlacklist.subscribe,
    localBlacklist.read,
    () => localBlacklist.empty
  );
  const mode = preferences.blacklistMode;

  return useMemo(() => {
    const posts = (pages ?? []).flatMap((page) => page.items);

    if (account) {
      return { posts, hidden: (pages ?? []).reduce((sum, page) => sum + page.hidden, 0) };
    }

    return applyLocalBlacklist(posts, entries, source, mode);
  }, [account, pages, entries, source, mode]);
}
