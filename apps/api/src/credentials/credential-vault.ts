import { Inject, Injectable } from "@nestjs/common";
import { type CredentialStatus, type SourceId, sourceIdSchema } from "@unibooru/schemas";

import type { Viewer } from "../auth/viewer";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { credentialScope, type RequestContext, type SourceCredential } from "../sources/credentials";
import { newSessionId } from "./credential-cookie";
import type { CredentialStore, StoredCredential } from "./credential-store";
import { SavedCredentials } from "./saved-credentials";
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
    @Inject(SavedCredentials) private readonly saved: SavedCredentials,
    @Inject(ENV) env: Pick<Env, "CREDENTIAL_TTL_SECONDS">
  ) {
    this.ttlSeconds = env.CREDENTIAL_TTL_SECONDS;
  }

  /**
   * The Credential a read carries, in the order of ADR 0005: this session's own key, then the Account's saved
   * key; when neither exists the request goes out anonymous or with the server's key (the adapter's fallback).
   * Using an ephemeral Credential keeps it alive: each call pushes its expiry back by the full TTL.
   */
  async scopeFor(viewer: Viewer, source: SourceId): Promise<CredentialScope> {
    const credential = await this.credentialFor(viewer.account?.id ?? null, viewer.credentialSession, source);

    return credential
      ? { context: { credential }, scope: credentialScope(credential) }
      : { context: undefined, scope: SHARED_SCOPE };
  }

  /**
   * The visitor's own Credential for a Source, never the server's. A background job signs a write with this:
   * a Favorite must land on the user's account, not the operator's.
   */
  async credentialFor(
    accountId: string | null,
    credentialSession: string | null,
    source: SourceId
  ): Promise<SourceCredential | null> {
    const ephemeral = credentialSession
      ? await this.store.use(credentialSession, source, this.ttlSeconds)
      : null;

    if (ephemeral) {
      return ephemeral.credential;
    }

    return accountId ? ((await this.saved.use(accountId, source))?.credential ?? null) : null;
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

    const status = (await this.sessionStatuses(sessionId)).find((item) => item.source === source);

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

  /** The operator configured a master key, so an Account may keep a key encrypted. */
  get savingEnabled(): boolean {
    return this.saved.enabled;
  }

  /** What is connected, without extending any of it: this session's keys, then the Account's saved ones. */
  async statuses(sessionId: string | null, accountId: string | null = null): Promise<CredentialStatus[]> {
    return [...(await this.sessionStatuses(sessionId)), ...(accountId ? await this.saved.list(accountId) : [])];
  }

  private async sessionStatuses(sessionId: string | null): Promise<CredentialStatus[]> {
    const set = sessionId ? await this.store.peek(sessionId) : null;

    return sourceIdSchema.options.flatMap((source) => {
      const entry = set?.entries[source];

      return entry && set
        ? [
            {
              source,
              user: entry.user,
              storage: "session" as const,
              expiresAt: iso(set.expiresAt),
            },
          ]
        : [];
    });
  }
}
