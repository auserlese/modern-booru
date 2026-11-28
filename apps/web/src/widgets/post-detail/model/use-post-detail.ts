import { useQuery, useQueryClient } from "@tanstack/react-query";

import { membershipKey } from "~/entities/collection";
import { postDetailQuery } from "~/entities/post";
import { postActionsKey } from "~/entities/post-action";
import type { PostDetail } from "~/shared/api";

/** The detail answer already holds the viewer's Favorite, Vote and Collections, so the caches their hooks read start full. */
function seedMine(client: ReturnType<typeof useQueryClient>, { post, mine }: PostDetail) {
  if (!mine) {
    return;
  }

  client.setQueryData([...postActionsKey, [post.id]], { actions: { [post.id]: mine.actions } });
  client.setQueryData([...membershipKey, [post.id]], { memberships: { [post.id]: mine.collectionIds } });
}

export function usePostDetail(postId: string) {
  const client = useQueryClient();

  return useQuery(postDetailQuery(client, postId, (detail) => seedMine(client, detail)));
}
