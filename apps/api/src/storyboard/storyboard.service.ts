import { Inject, Injectable } from "@nestjs/common";
import type { Storyboard } from "@unibooru/schemas";

import type { Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { RenditionUrlBuilder } from "../sources/imagor";
import { SourcesService } from "../sources/sources.service";
import { RENDITION_URLS } from "../sources/tokens";
import { spriteSize } from "./layout";
import type { StoryboardQueue } from "./queue";
import { storyboardState, storyboardTarget } from "./state";
import type { StoryboardStore } from "./store";
import { STORYBOARD_QUEUE, STORYBOARD_STORE } from "./tokens";

@Injectable()
export class StoryboardService {
  constructor(
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(STORYBOARD_STORE) private readonly store: StoryboardStore | null,
    @Inject(STORYBOARD_QUEUE) private readonly queue: StoryboardQueue,
    @Inject(RENDITION_URLS) private readonly urls: RenditionUrlBuilder,
    @Inject(ENV) private readonly env: Pick<Env, "STORYBOARD_MAX_BYTES">
  ) {}

  /** The Post's storyboard, asking for a build when there is none. Resolving the Post as the viewer applies its visibility rules. */
  async ensure(postId: string, viewer: Viewer): Promise<Storyboard> {
    const post = await this.sources.getSourcePost(postId, viewer);
    const target = storyboardTarget(this.store !== null, post, this.env.STORYBOARD_MAX_BYTES);

    if (target.kind === "unavailable" || !this.store) {
      return { status: "unavailable" };
    }

    const { key } = target.build;
    const [layout, build] = await Promise.all([this.store.getManifest(key), this.queue.state(key)]);
    const state = storyboardState(key, layout, build);

    if (state.kind === "ready") {
      const size = spriteSize(state.layout);

      return {
        status: "ready",
        sprite: this.urls.stored(state.key, size.width, size.height),
        ...state.layout,
      };
    }

    if (state.kind === "missing") {
      await this.queue.enqueue(target.build);

      return { status: "pending" };
    }

    return { status: state.kind };
  }
}
