import { Inject, Injectable } from "@nestjs/common";
import { type CredentialStatus, type SourceId, sourceIdSchema } from "@nocturne/schemas";

import type { Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { credentialScope, type RequestContext, type SourceCredential } from "../sources/credentials";
import { newSessionId } from "./credential-cookie";
import type { CredentialStore, StoredCredential } from "./credential-store";
import { CREDENTIAL_STORE } from "./tokens";

/** The scope of every request that carries no Credential of the visitor's own: anonymous readers and the server's key alike. */
export const SHARED_SCOPE = "shared";

/** What a request to a Source carries for this visitor, and the name its cache entries are filed under. */
export type CredentialScope = { context: RequestContext | undefined; scope: string };

const iso = (epochMs: number) => new Date(epochMs).toISOString();

/**
 * The visitor's ephemeral Credentials (ADR 0005). The Credential set is found by the id in the opaque cookie.
 * Only this class reads secrets back out of the store, and only to put them on an upstream request.
 */
@Injectable()
export class CredentialVault {
  private readonly ttlSeconds: number;

  constructor(
    @Inject(CREDENTIAL_STORE) private readonly store: CredentialStore,
    @Inject(ENV) env: Pick<Env, "CREDENTIAL_TTL_SECONDS">
  ) {
    this.ttlSeconds = env.CREDENTIAL_TTL_SECONDS;
  }

  /** Using a Credential keeps it alive: each call pushes its expiry back by the full TTL. */
  async scopeFor(viewer: Viewer, source: SourceId): Promise<CredentialScope> {
    const entry = viewer.credentialSession
      ? await this.store.use(viewer.credentialSession, source, this.ttlSeconds)
      : null;

    return entry
      ? { context: { credential: entry.credential }, scope: credentialScope(entry.credential) }
      : { context: undefined, scope: SHARED_SCOPE };
  }

  /** Files an accepted Credential under the visitor's set, starting a set when they have none (or theirs lapsed). */
  async connect(
    currentSession: string | null,
    source: SourceId,
    user: string,
    credential: SourceCredential
  ): Promise<{ sessionId: string; status: CredentialStatus }> {
    const sessionId = currentSession ?? newSessionId();
    const entry: StoredCredential = { user, credential, verifiedAt: Date.now() };

    await this.store.put(sessionId, source, entry, this.ttlSeconds);

    const status = (await this.statuses(sessionId)).find((item) => item.source === source);

    if (!status) {
      throw new Error("A Credential just stored is missing.");
    }

    return { sessionId, status };
  }

  async disconnect(sessionId: string | null, source: SourceId): Promise<void> {
    if (sessionId) {
      await this.store.remove(sessionId, source);
    }
  }

  /** What is connected, without extending any of it. */
  async statuses(sessionId: string | null): Promise<CredentialStatus[]> {
    const set = sessionId ? await this.store.peek(sessionId) : null;

    return sourceIdSchema.options.flatMap((source) => {
      const entry = set?.entries[source];

      return entry && set
        ? [
            {
              source,
              user: entry.user,
              verifiedAt: iso(entry.verifiedAt),
              expiresAt: iso(set.expiresAt),
            },
          ]
        : [];
    });
  }
}
