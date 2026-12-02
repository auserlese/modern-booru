import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCapture, type PostSurface } from "~/shared/analytics";
import { sourceOfPostId } from "~/shared/lib/routes";
import {
  patchCard,
  restoreCards,
  snapshotCards,
  type PostActions,
  type VoteReason,
  type VoteValue,
} from "~/shared/api";

import { postActionsKey, postActionsQuery, retrySync, setVote } from "../api/post-action-queries";

type ActionsAnswer = { actions: Record<string, PostActions> };

/** The Account's Favorite and Vote on one Post. Absent until it acts on it. */
export function usePostActions(postId: string | undefined, signedIn: boolean) {
  const query = useQuery(postActionsQuery(postId ? [postId] : [], signedIn));

  return { actions: postId ? query.data?.actions[postId] : undefined, query };
}

function patchVote(client: QueryClient, postId: string, value: VoteValue) {
  for (const query of client.getQueryCache().findAll({ queryKey: postActionsKey })) {
    client.setQueryData<ActionsAnswer>(query.queryKey, (old) =>
      old
        ? {
            actions: {
              ...old.actions,
              [postId]: {
                favorite: old.actions[postId]?.favorite ?? null,
                vote: { value, sync: { state: "pending", reason: null } },
              },
            },
          }
        : old
    );
  }
}

/** Shows a vote at once in every cached answer, and returns what puts the old answers back. */
export function applyVoteOptimistically(client: QueryClient, postId: string, value: VoteValue) {
  const before = client.getQueriesData<ActionsAnswer>({ queryKey: postActionsKey });
  const cards = snapshotCards(client);

  patchVote(client, postId, value);
  patchCard(client, postId, { vote: value });

  return () => {
    for (const [key, data] of before) {
      client.setQueryData(key, data);
    }

    restoreCards(client, cards);
  };
}

/** A vote, with the reason when it is a down vote that says more than "no". */
export type VoteInput = VoteValue | { value: VoteValue; reason: VoteReason };

const valueOf = (input: VoteInput): VoteValue => (typeof input === "object" ? input.value : input);

/** Votes instantly in the UI, then on the API; a failure puts the old answer back. */
export function useVote(postId: string, surface: PostSurface) {
  const client = useQueryClient();
  const capture = useCapture();

  return useMutation({
    mutationFn: (input: VoteInput) =>
      typeof input === "object"
        ? setVote(postId, input.value, input.reason)
        : setVote(postId, input),
    onMutate: async (input) => {
      const value = valueOf(input);

      await client.cancelQueries({ queryKey: postActionsKey });

      return { rollback: applyVoteOptimistically(client, postId, value) };
    },
    onError: (_error, _value, context) => context?.rollback(),
    onSuccess: (_answer, input) => {
      capture("post:vote_update", {
        source_id: sourceOfPostId(postId),
        vote_value: valueOf(input),
        has_reason: typeof input === "object",
        surface,
      });
    },
    onSettled: () => client.invalidateQueries({ queryKey: postActionsKey }),
  });
}

/** Pushes again whatever of a Post's Favorite and Vote did not sync. */
export function useRetrySync() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (postId: string) => retrySync(postId),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: postActionsKey });
      await client.invalidateQueries({ queryKey: ["collection-items"] });
    },
  });
}
