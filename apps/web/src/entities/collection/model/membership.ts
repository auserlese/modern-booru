import { type QueryClient, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import type { Collection } from "~/shared/api";

import {
  addCollectionItem,
  collectionItemsKey,
  collectionsKey,
  collectionsQuery,
  membershipKey,
  membershipQuery,
  removeCollectionItem,
} from "../api/collection-queries";

/** Posts per membership request. Chunks are by position, so loading another page never changes an earlier key. */
const CHUNK = 30;

type Memberships = Record<string, string[]>;

function requestedIds(key: readonly unknown[]): readonly string[] {
  const ids = key[1];

  return Array.isArray(ids) && ids.every((id): id is string => typeof id === "string") ? ids : [];
}

/** Writes a Post in or out of every cached membership answer that asked about it. */
function patchMembership(
  client: QueryClient,
  postId: string,
  collectionId: string,
  member: boolean
) {
  for (const query of client.getQueryCache().findAll({ queryKey: membershipKey })) {
    if (!requestedIds(query.queryKey).includes(postId)) {
      continue;
    }

    client.setQueryData<{ memberships: Memberships }>(query.queryKey, (old) => {
      const current = old?.memberships ?? {};
      const others = (current[postId] ?? []).filter((id) => id !== collectionId);
      const next = member ? [...others, collectionId] : others;
      const { [postId]: _dropped, ...rest } = current;

      return { memberships: next.length > 0 ? { ...rest, [postId]: next } : rest };
    });
  }
}

/** The Account's Collections. Disabled for visitors, who have none. */
export function useCollections(signedIn: boolean) {
  return useQuery({ ...collectionsQuery, enabled: signedIn });
}

export const favoritesOf = (collections: readonly Collection[] | undefined) =>
  collections?.find((collection) => collection.kind === "favorites");

type MembershipChange = { postId: string; collectionId: string; member: boolean };

/** Add or remove a Post from a Collection, instantly in the UI, then on the server; a failure puts it back. */
export function useSetMembership() {
  const client = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationFn: async ({ postId, collectionId, member }: MembershipChange) => {
      await (member
        ? addCollectionItem(collectionId, postId)
        : removeCollectionItem(collectionId, postId));
    },
    onMutate: ({ postId, collectionId, member }) => {
      patchMembership(client, postId, collectionId, member);
    },
    onError: (_error, { postId, collectionId, member }) => {
      patchMembership(client, postId, collectionId, !member);
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: collectionsKey }),
        client.invalidateQueries({ queryKey: collectionItemsKey }),
      ]),
  });

  return useCallback(
    (postId: string, collectionId: string, member: boolean) =>
      mutateAsync({ postId, collectionId, member }),
    [mutateAsync]
  );
}

/** For each Post of the list, the ids of the Collections that hold it. Empty for visitors. */
export function useMemberships(
  postIds: readonly string[],
  signedIn: boolean
): Map<string, readonly string[]> {
  const chunks: string[][] = [];

  for (let at = 0; at < postIds.length; at += CHUNK) {
    chunks.push(postIds.slice(at, at + CHUNK));
  }

  const results = useQueries({
    queries: chunks.map((ids) => membershipQuery(ids, signedIn)),
  });
  const signature = results.map((result) => result.dataUpdatedAt).join(",");

  return useMemo(() => {
    const merged = new Map<string, readonly string[]>();

    for (const result of results) {
      for (const [postId, ids] of Object.entries(result.data?.memberships ?? {})) {
        merged.set(postId, ids);
      }
    }

    return merged;
    // `signature` changes exactly when some answer does; `results` itself is a new array every render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
}
