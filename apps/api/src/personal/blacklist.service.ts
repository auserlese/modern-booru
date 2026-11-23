import { Inject, Injectable } from "@nestjs/common";
import {
  BLACKLIST_MAX_ENTRIES,
  type Blacklist,
  type BlacklistEntry,
  type BlacklistMode,
  type SourceId,
  sourceIdSchema,
} from "@nocturne/schemas";
import { type MatchablePost, blacklistedBy, compileBlacklist, parseBlacklistEntry } from "@nocturne/query";
import { and, asc, count, eq, isNull } from "drizzle-orm";

import type { Viewer } from "../auth/viewer";
import type { Database } from "../db/db.module";
import { blacklistEntries } from "../db/schema";
import { DB } from "../db/tokens";
import { PreferencesService } from "../preferences/preferences.service";
import { SourceError } from "../sources/errors";

type Row = typeof blacklistEntries.$inferSelect;

const toEntry = (row: Row): BlacklistEntry => ({
  id: row.id,
  term: row.term,
  source: sourceIdSchema.nullable().catch(null).parse(row.source),
  createdAt: row.createdAt.toISOString(),
});

/** What one request knows about the asking Account's Blacklist. Anonymous requests get an inert one. */
export class ViewerBlacklist {
  constructor(
    readonly mode: BlacklistMode,
    private readonly rules: readonly { source: string | null; compiled: ReturnType<typeof compileBlacklist> }[]
  ) {}

  static readonly none = new ViewerBlacklist("show", []);

  get hides(): boolean {
    return this.mode === "hide";
  }

  /** The entry text the Post matches, or null. Always null when the mode is `show`. */
  markFor(source: SourceId, post: MatchablePost): string | null {
    if (this.mode === "show") {
      return null;
    }

    for (const rule of this.rules) {
      if (rule.source === null || rule.source === source) {
        const hit = blacklistedBy(rule.compiled, post);

        if (hit) {
          return hit;
        }
      }
    }

    return null;
  }
}

/** Blacklist entries per Account, and the per-request view the posts flow applies (blur marks, hide removes). */
@Injectable()
export class BlacklistService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(PreferencesService) private readonly preferences: PreferencesService
  ) {}

  async list(accountId: string): Promise<Blacklist> {
    const rows = await this.db
      .select()
      .from(blacklistEntries)
      .where(eq(blacklistEntries.userId, accountId))
      .orderBy(asc(blacklistEntries.createdAt), asc(blacklistEntries.id));

    return { items: rows.map(toEntry) };
  }

  /** Idempotent: adding an entry the Account already has returns it. The term is stored normalized. */
  async add(accountId: string, input: { term: string; source: SourceId | null }): Promise<BlacklistEntry> {
    const parsed = parseBlacklistEntry(input.term);

    if (!parsed.ok) {
      throw new SourceError("invalid_query", "This is not a valid Blacklist entry.", {
        terms: [input.term],
      });
    }

    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(blacklistEntries)
      .where(eq(blacklistEntries.userId, accountId));

    const [inserted] = await this.db
      .insert(blacklistEntries)
      .values({ userId: accountId, source: input.source, term: parsed.text })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      if (total >= BLACKLIST_MAX_ENTRIES) {
        await this.db.delete(blacklistEntries).where(eq(blacklistEntries.id, inserted.id));
        throw new SourceError("limit_reached", "The Blacklist is full.");
      }

      return toEntry(inserted);
    }

    const [existing] = await this.db
      .select()
      .from(blacklistEntries)
      .where(
        and(
          eq(blacklistEntries.userId, accountId),
          eq(blacklistEntries.term, parsed.text),
          input.source === null ? isNull(blacklistEntries.source) : eq(blacklistEntries.source, input.source)
        )
      );

    if (!existing) {
      throw new Error("A conflicting Blacklist entry vanished.");
    }

    return toEntry(existing);
  }

  async remove(accountId: string, id: string): Promise<void> {
    const removed = await this.db
      .delete(blacklistEntries)
      .where(and(eq(blacklistEntries.id, id), eq(blacklistEntries.userId, accountId)))
      .returning({ id: blacklistEntries.id });

    if (removed.length === 0) {
      throw new SourceError("not_found", "No such Blacklist entry.");
    }
  }

  async forViewer(viewer: Viewer): Promise<ViewerBlacklist> {
    if (!viewer.account) {
      return ViewerBlacklist.none;
    }

    const { preferences } = await this.preferences.get(viewer.account.id);

    if (preferences.blacklistMode === "show") {
      return ViewerBlacklist.none;
    }

    const { items } = await this.list(viewer.account.id);

    return new ViewerBlacklist(
      preferences.blacklistMode,
      items.map((entry) => ({ source: entry.source, compiled: compileBlacklist([entry.term]) }))
    );
  }
}
