import { Inject, Injectable } from "@nestjs/common";
import {
  SAVED_SEARCHES_MAX,
  type SavedSearch,
  type SavedSearchList,
  type SourceId,
  sourceIdSchema,
} from "@unibooru/schemas";
import { and, asc, count, eq } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { savedSearches } from "../db/schema";
import { DB } from "../db/tokens";
import { SourceError } from "../sources/errors";
import { isUniqueViolation } from "./unique-violation";

type Row = typeof savedSearches.$inferSelect;

const toSavedSearch = (row: Row): SavedSearch => ({
  id: row.id,
  source: sourceIdSchema.parse(row.source),
  name: row.name,
  q: row.q,
  raw: row.raw,
  createdAt: row.createdAt.toISOString(),
});

/** A SavedSearch is a named Query for one Source. Every row is read and written through the owner's id. */
@Injectable()
export class SavedSearchesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async list(accountId: string, source?: SourceId): Promise<SavedSearchList> {
    const rows = await this.db
      .select()
      .from(savedSearches)
      .where(
        and(
          eq(savedSearches.userId, accountId),
          source ? eq(savedSearches.source, source) : undefined
        )
      )
      .orderBy(asc(savedSearches.createdAt), asc(savedSearches.id));

    return { items: rows.map(toSavedSearch) };
  }

  async create(
    accountId: string,
    input: { source: SourceId; name: string; q: string; raw: boolean }
  ): Promise<SavedSearch> {
    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(savedSearches)
      .where(eq(savedSearches.userId, accountId));

    if (total >= SAVED_SEARCHES_MAX) {
      throw new SourceError("limit_reached", "There are too many saved searches.");
    }

    try {
      const [row] = await this.db
        .insert(savedSearches)
        .values({ userId: accountId, ...input })
        .returning();

      if (!row) {
        throw new Error("Insert returned no row.");
      }

      return toSavedSearch(row);
    } catch (error) {
      throw this.nameTaken(error);
    }
  }

  async rename(accountId: string, id: string, name: string): Promise<SavedSearch> {
    try {
      const [row] = await this.db
        .update(savedSearches)
        .set({ name })
        .where(and(eq(savedSearches.id, id), eq(savedSearches.userId, accountId)))
        .returning();

      if (!row) {
        throw new SourceError("not_found", "No such saved search.");
      }

      return toSavedSearch(row);
    } catch (error) {
      throw this.nameTaken(error);
    }
  }

  async remove(accountId: string, id: string): Promise<void> {
    const removed = await this.db
      .delete(savedSearches)
      .where(and(eq(savedSearches.id, id), eq(savedSearches.userId, accountId)))
      .returning({ id: savedSearches.id });

    if (removed.length === 0) {
      throw new SourceError("not_found", "No such saved search.");
    }
  }

  private nameTaken(error: unknown): unknown {
    return isUniqueViolation(error)
      ? new SourceError("conflict", "A saved search with this name already exists for this Source.")
      : error;
  }
}
