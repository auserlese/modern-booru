import { followKey } from "@unibooru/query";
import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { PostCard, PostCardMine } from "./types";

/** Every cached list a grid draws: the searches (`["posts", ...]`) and the For You feeds (`["for-you", ...]`). */
const LIST_KEYS: readonly QueryKey[] = [["posts"], ["for-you"]];

type Listed = { pages: { items: PostCard[]; follow?: { id: string } | null }[] };

/** The cached lists as they stand, to put back when a write the UI already showed fails. */
export type CardSnapshot = [QueryKey, Listed | undefined][];

export const snapshotCards = (client: QueryClient): CardSnapshot =>
  LIST_KEYS.flatMap((queryKey) => client.getQueriesData<Listed>({ queryKey }));

export function restoreCards(client: QueryClient, snapshot: CardSnapshot): void {
  for (const [key, data] of snapshot) {
    client.setQueryData(key, data);
  }
}

/**
 * Says on every cached search whose text is this follow's key whether it is followed now, so the Follow button
 * of a search already open shows the change without asking again.
 */
export function patchFollow(
  client: QueryClient,
  target: { source: string; q: string; raw: boolean },
  follow: { id: string } | null
): void {
  const key = followKey(target.q, target.raw);

  for (const [queryKey, data] of client.getQueriesData<Listed>({
    queryKey: ["posts", target.source],
  })) {
    const [, , q, raw] = queryKey;
    const [first, ...rest] = data?.pages ?? [];

    if (
      !data ||
      !first ||
      typeof q !== "string" ||
      typeof raw !== "boolean" ||
      followKey(q, raw) !== key
    ) {
      continue;
    }

    client.setQueryData<Listed>(queryKey, { ...data, pages: [{ ...first, follow }, ...rest] });
  }
}

function withPatched<TPage extends { items: PostCard[] }>(
  page: TPage,
  postId: string,
  patch: Partial<PostCardMine>
): TPage {
  const items: PostCard[] = [];

  for (const post of page.items) {
    items.push(
      post.id === postId && post.mine ? { ...post, mine: { ...post.mine, ...patch } } : post
    );
  }

  return { ...page, items };
}

/** Changes the viewer's own state on one Post in every cached list that holds it, so each grid shows it at once. */
export function patchCard(client: QueryClient, postId: string, patch: Partial<PostCardMine>): void {
  for (const [key, data] of snapshotCards(client)) {
    const holds = data?.pages.some((page) => page.items.some((post) => post.id === postId));

    if (!data || !holds) {
      continue;
    }

    client.setQueryData<Listed>(key, {
      ...data,
      pages: data.pages.map((page) => withPatched(page, postId, patch)),
    });
  }
}
