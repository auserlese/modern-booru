import { Inject, Injectable } from "@nestjs/common";
import { type CredentialStatus, type SourceId, sourceIdSchema } from "@nocturne/schemas";
import { and, eq, ne } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { credentials } from "../db/schema";
import { DB } from "../db/tokens";
import { SourceError } from "../sources/errors";
import { type SourceCredential, sourceCredentialSchema } from "../sources/credentials";
import type { SecretBox } from "./secret-box";
import { SECRET_BOX } from "./tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

const TOUCH_AFTER_MS = inMilliseconds(1, TIME_UNIT.HOUR);

const contextOf = (accountId: string, source: SourceId) => `credential:${accountId}:${source}`;

export type SavedCredential = { user: string; credential: SourceCredential; verifiedAt: Date };

/**
 * An Account's saved Credentials (ADR 0005). Secrets are sealed with the master key and opened only here,
 * in memory, for the request or job that signs an upstream call. Nothing else reads the ciphertext column.
 */
@Injectable()
export class SavedCredentials {
  constructor(
    @Inject(DB) readonly db: Database,
    @Inject(SECRET_BOX) private readonly box: SecretBox | null
  ) {}

  get enabled(): boolean {
    return this.box !== null;
  }

  async save(
    accountId: string,
    source: SourceId,
    user: string,
    credential: SourceCredential
  ): Promise<void> {
    if (!this.box) {
      throw new SourceError("saving_unavailable", "This server cannot keep keys; it has no master key.");
    }

    const sealed = this.box.seal(JSON.stringify(credential), contextOf(accountId, source));
    const verifiedAt = new Date();
    const row = {
      userLabel: user,
      ciphertext: sealed.ciphertext,
      nonce: sealed.nonce,
      keyVersion: sealed.keyVersion,
      verifiedAt,
    };

    await this.db
      .insert(credentials)
      .values({ accountId, source, ...row })
      .onConflictDoUpdate({ target: [credentials.accountId, credentials.source], set: { ...row, lastUsedAt: null } });
  }

  /** The key to sign with, or null when there is none or it cannot be opened (a wrong master key reads as "no key"). */
  async use(accountId: string, source: SourceId): Promise<SavedCredential | null> {
    if (!this.box) {
      return null;
    }

    const [row] = await this.db
      .select()
      .from(credentials)
      .where(and(eq(credentials.accountId, accountId), eq(credentials.source, source)));

    if (!row) {
      return null;
    }

    let credential: SourceCredential;

    try {
      credential = sourceCredentialSchema.parse(
        JSON.parse(
          this.box.open(
            { ciphertext: row.ciphertext, nonce: row.nonce, keyVersion: row.keyVersion },
            contextOf(accountId, source)
          )
        )
      );
    } catch {
      return null;
    }

    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_AFTER_MS) {
      await this.db
        .update(credentials)
        .set({ lastUsedAt: new Date() })
        .where(and(eq(credentials.accountId, accountId), eq(credentials.source, source)));
    }

    return { user: row.userLabel, credential, verifiedAt: row.verifiedAt };
  }

  /** Metadata only: the ciphertext is not even selected. */
  async list(accountId: string): Promise<CredentialStatus[]> {
    const rows = await this.db
      .select({
        source: credentials.source,
        userLabel: credentials.userLabel,
        verifiedAt: credentials.verifiedAt,
      })
      .from(credentials)
      .where(eq(credentials.accountId, accountId));

    return rows.flatMap((row) => {
      const source = sourceIdSchema.safeParse(row.source);

      return source.success
        ? [
            {
              source: source.data,
              user: row.userLabel,
              verifiedAt: row.verifiedAt.toISOString(),
              storage: "saved" as const,
              expiresAt: null,
            },
          ]
        : [];
    });
  }

  async remove(accountId: string, source: SourceId): Promise<void> {
    await this.db
      .delete(credentials)
      .where(and(eq(credentials.accountId, accountId), eq(credentials.source, source)));
  }

  /** Forget every saved key of an Account. The Account's deletion also cascades here through the foreign key. */
  async forgetAccount(accountId: string): Promise<void> {
    await this.db.delete(credentials).where(eq(credentials.accountId, accountId));
  }

  /**
   * Re-seals every row not under the current master key. Safe to run again after a crash: rows already on the
   * current version are skipped. Returns how many it moved and how many it could not open (left untouched).
   */
  async rotate(): Promise<{ rotated: number; unreadable: number }> {
    if (!this.box) {
      throw new Error("Set CREDENTIAL_MASTER_KEY to rotate.");
    }

    const stale = await this.db
      .select()
      .from(credentials)
      .where(ne(credentials.keyVersion, this.box.currentVersion));
    let rotated = 0;
    let unreadable = 0;

    for (const row of stale) {
      const context = `credential:${row.accountId}:${row.source}`;

      try {
        const plain = this.box.open(
          { ciphertext: row.ciphertext, nonce: row.nonce, keyVersion: row.keyVersion },
          context
        );
        const sealed = this.box.seal(plain, context);

        // oxlint-disable-next-line no-await-in-loop
        await this.db
          .update(credentials)
          .set({ ciphertext: sealed.ciphertext, nonce: sealed.nonce, keyVersion: sealed.keyVersion })
          .where(
            and(
              eq(credentials.accountId, row.accountId),
              eq(credentials.source, row.source),
              eq(credentials.keyVersion, row.keyVersion)
            )
          );
        rotated += 1;
      } catch {
        unreadable += 1;
      }
    }

    return { rotated, unreadable };
  }
}
