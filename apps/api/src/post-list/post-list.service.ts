import { Inject, Injectable } from "@nestjs/common";
import { followTargetOf, type FollowTargetOf } from "@unibooru/query";
import type { PostPage, SourceId } from "@unibooru/schemas";

import type { Viewer } from "../auth/viewer";
import { FollowsService } from "../follows/follows.service";
import { SourcesService, type PostQuery } from "../sources/sources.service";
import { PostCards } from "./post-cards.service";

/** A page of Posts as a grid draws them, and on the first page the Follow of the search itself. */
@Injectable()
export class PostListService {
  constructor(
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(PostCards) private readonly cards: PostCards,
    @Inject(FollowsService) private readonly follows: FollowsService
  ) {}

  async list(query: PostQuery, viewer: Viewer): Promise<PostPage> {
    const { items, ...page } = await this.sources.listPosts(query, viewer);
    const accountId = viewer.account?.id;
    const target = accountId && query.cursor === null ? followTargetOf(query.source, query.q, query.raw) : null;
    const [cards, follow] = await Promise.all([
      this.cards.page(items, viewer),
      accountId && query.cursor === null ? this.followOf(accountId, target) : undefined,
    ]);

    return { ...page, ...cards, ...(follow === undefined ? {} : { follow }) };
  }

  private async followOf(accountId: string, target: FollowTargetOf<SourceId> | null) {
    const found = target ? await this.follows.find(accountId, target) : null;

    return found ? { id: found.id } : null;
  }
}
