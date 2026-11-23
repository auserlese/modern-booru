import { Inject, Injectable } from "@nestjs/common";
import { type Comment, parsePostId } from "@nocturne/schemas";

import type { Viewer } from "../auth/viewer";
import { CredentialVault } from "../credentials/credential-vault";
import { SourceError } from "../sources/errors";
import type { SourceRegistry } from "../sources/registry";
import { SourcesService } from "../sources/sources.service";
import { SOURCE_REGISTRY } from "../sources/tokens";

/**
 * Comments are not local-first (ADR 0008): a comment is read as the Source shows it and posted straight to
 * it, so the Source's own moderation and limits answer the writer, and an error reaches the form.
 */
@Injectable()
export class CommentsService {
  constructor(
    @Inject(SOURCE_REGISTRY) private readonly registry: SourceRegistry,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(CredentialVault) private readonly vault: CredentialVault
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

    const { context } = await this.vault.scopeFor(viewer, parsed.source);

    return adapter.listComments(parsed.nativeId, context);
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
  }
}
