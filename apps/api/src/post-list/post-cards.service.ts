import { Inject, Injectable } from "@nestjs/common";
import type { Post, PostCard, PostCardMine, TagCount } from "@unibooru/schemas";

import type { Viewer } from "../auth/viewer";
import { CollectionsService } from "../personal/collections.service";
import { ActionsService } from "../writeback/actions.service";
import { tagCountsOf, toCard } from "./post-card";

/**
 * Posts as a grid draws them: slimmed to what a tile shows, with the viewer's own heart and Vote on each. The
 * viewer's state is read here, beside the list, so the browser asks once instead of once more for each of them.
 */
@Injectable()
export class PostCards {
  constructor(
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(CollectionsService) private readonly collections: CollectionsService
  ) {}

  /** The cards of a page and the tags its Posts carry, counted once here so the browser need not hold every tag. */
  async page(posts: readonly Post[], viewer: Viewer): Promise<{ items: PostCard[]; tagCounts: TagCount[] }> {
    return { items: await this.of(posts, viewer), tagCounts: tagCountsOf(posts) };
  }

  private async of(posts: readonly Post[], viewer: Viewer): Promise<PostCard[]> {
    const accountId = viewer.account?.id;

    if (!accountId) {
      return posts.map((post) => toCard(post, null));
    }

    const ids = posts.map((post) => post.id);
    const [{ actions }, favorites] = await Promise.all([
      this.actions.forPosts(accountId, ids),
      this.collections.favoritePostIds(accountId, ids),
    ]);
    const mineOf = (id: string): PostCardMine => ({
      favorite: favorites.has(id),
      vote: actions[id]?.vote?.value ?? 0,
    });

    return posts.map((post) => toCard(post, mineOf(post.id)));
  }
}
