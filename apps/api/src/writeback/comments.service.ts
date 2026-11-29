import { Inject, Injectable } from "@nestjs/common";
import { type Comment, commentSchema, parsePostId } from "@unibooru/schemas";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import { CredentialVault, SHARED_SCOPE } from "../credentials/credential-vault";
import type { UpstreamCache } from "../sources/cache";
import { cacheKeys } from "../sources/cache-keys";
import { credentialScope } from "../sources/credentials";
import { SourceError } from "../sources/errors";
import type { SourceRegistry } from "../sources/registry";
import { SourcesService } from "../sources/sources.service";
import { SOURCE_REGISTRY, UPSTREAM_CACHE } from "../sources/tokens";

const COMMENTS_TTL_SECONDS = 60;
const commentListSchema = z.array(commentSchema);

/**
 * Comments are not local-first (ADR 0008): a comment is read as the Source shows it and posted straight to
 * it, so the Source's own moderation and limits answer the writer, and an error reaches the form.
 */
@Injectable()
export class CommentsService {
  constructor(
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(CredentialVault) private readonly vault: CredentialVault,
    @Inject(UPSTREAM_CACHE) private readonly cache: UpstreamCache
  ) {}

  async list(id: string, viewer: Viewer): Promise<Comment[]> {
    const parsed = parsePostId(id);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const adapter = this.registry.get(parsed.source);

    if (!adapter.listComments) {
      throw new SourceError("unsupported_capability", `${adapter.info.name} does not give its comments out.`);
    }

    // Reads the Post first, so Safe mode and a missing Post answer as they do everywhere else.
    await this.sources.getSourcePost(id, viewer);

    const { context, scope } = await this.vault.scopeFor(viewer, parsed.source);

    return this.cache.remember(
      cacheKeys.comments(this.registry.upstreamId(parsed.source), scope, parsed.nativeId),
      COMMENTS_TTL_SECONDS,
      commentListSchema,
      () => adapter.listComments?.(parsed.nativeId, context) ?? Promise.resolve([])
    );
  }

  async post(id: string, body: string, viewer: Viewer): Promise<void> {
    const parsed = parsePostId(id);

    if (!parsed) {
      throw new SourceError("not_found", "No such post.");
    }

    const adapter = this.registry.get(parsed.source);

    if (!adapter.writes.comment) {
      throw new SourceError("unsupported_capability", `${adapter.info.name} does not take comments from here.`);
    }

    await this.sources.getSourcePost(id, viewer);

    const credential = await this.vault.credentialFor(
      viewer.account?.id ?? null,
      viewer.credentialSession,
      parsed.source
    );

    if (!credential) {
      throw new SourceError("credentials_required", `Connect your ${adapter.info.name} key to comment.`);
    }

    await adapter.writes.comment(parsed.nativeId, body, credential);

    // The writer's own list and the shared one both lack the new comment now.
    const upstream = this.registry.upstreamId(parsed.source);

    await Promise.all(
      [credentialScope(credential), SHARED_SCOPE].map((scope) =>
        this.cache.forget(cacheKeys.comments(upstream, scope, parsed.nativeId))
      )
    );
  }
}
