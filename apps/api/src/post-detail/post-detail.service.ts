import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PostDetail } from "@nocturne/schemas";

import type { Viewer } from "../auth/viewer";
import { CollectionsService } from "../personal/collections.service";
import { SourceError } from "../sources/errors";
import { ExtrasService } from "../sources/extras.service";
import { SourcesService } from "../sources/sources.service";
import { ActionsService } from "../writeback/actions.service";

const log = new Logger("PostDetail");

/** One Post with the small, quick things the detail view draws it with. Each part is read where it already lives. */
@Injectable()
export class PostDetailService {
  constructor(
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(ExtrasService) private readonly extras: ExtrasService,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(CollectionsService) private readonly collections: CollectionsService
  ) {}

  async get(id: string, viewer: Viewer): Promise<PostDetail> {
    // The Post decides the answer: when it fails, so does this, with the same typed error.
    const post = await this.sources.getPost(id, viewer);
    const capabilities = this.sources.listSources().items.find((source) => source.id === post.source)?.capabilities ?? [];
    const [notes, mine] = await Promise.all([
      capabilities.includes("notes") ? this.notesOf(id, viewer) : null,
      viewer.account ? this.mineOf(viewer.account.id, post.id) : null,
    ]);

    return { post, capabilities, notes, mine };
  }

  /** Notes are an extra on top of the image: a Source that cannot answer them leaves the Post showing, without them. */
  private async notesOf(id: string, viewer: Viewer): Promise<PostDetail["notes"]> {
    try {
      return await this.extras.listNotes(id, viewer);
    } catch (error) {
      if (error instanceof SourceError) {
        log.warn({ msg: "notes left out", id, code: error.code });

        return null;
      }

      throw error;
    }
  }

  private async mineOf(accountId: string, postId: string): Promise<NonNullable<PostDetail["mine"]>> {
    const [{ actions }, { memberships }] = await Promise.all([
      this.actions.forPosts(accountId, [postId]),
      this.collections.membership(accountId, [postId]),
    ]);

    return {
      actions: actions[postId] ?? { favorite: null, vote: null },
      collectionIds: memberships[postId] ?? [],
    };
  }
}
