import { uniq } from "es-toolkit";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { SourceId, Tag } from "@unibooru/schemas";
import type { TagRelations } from "@unibooru/query";
import { and, eq, inArray, min, sql } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { tagRelations, tags } from "../db/schema";
import { DB } from "../db/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";

/** Relations are served locally only while the last complete sweep is this young; older, the Source is asked (ADR 0014). */
const RELATIONS_FRESH_MS = inMilliseconds(48, TIME_UNIT.HOUR);
/** A Source applies a new implication to older Posts over time, so only an edge this old is used to drop a term. */
const IMPLICATION_TRUST_MS = inMilliseconds(7, TIME_UNIT.DAY);
/** Implication levels followed: a chain longer than this is not one a Query is written with. */
const CLOSURE_DEPTH = 5;

/**
 * Reads the Tag catalog to dress tags a Source's post lists carry bare (name only, so every chip would be `general`).
 * A tag the catalog does not know, or a catalog that cannot be read, leaves the tag as the adapter gave it.
 */
/** Names per query, so a Taste model with thousands of tags stays far below Postgres' parameter limit. */
const COUNT_BATCH = 5000;

@Injectable()
export class TagCatalog {
  private readonly log = new Logger("TagCatalog");

  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * The category the catalog gives each name it knows. A name it does not know is absent, and so is every name when
   * the catalog cannot be read, so the caller keeps the category the Post carried.
   */
  async categories(
    source: SourceId,
    names: readonly string[]
  ): Promise<Record<string, Tag["category"]>> {
    const found: Record<string, Tag["category"]> = {};

    try {
      for (let at = 0; at < names.length; at += COUNT_BATCH) {
        // oxlint-disable-next-line no-await-in-loop
        const rows = await this.db
          .select({ name: tags.name, category: tags.category })
          .from(tags)
          .where(
            and(eq(tags.source, source), inArray(tags.name, names.slice(at, at + COUNT_BATCH)))
          );

        for (const row of rows) {
          found[row.name] = row.category;
        }
      }
    } catch (error) {
      this.log.warn({
        msg: "catalog unreadable, categories left as rated",
        source,
        error: String(error),
      });

      return {};
    }

    return found;
  }

  /**
   * Post counts of the names the catalog knows, for ranking. A name it does not know is absent, and so is every
   * name when the catalog cannot be read, so the caller asks the Source for what is missing.
   */
  async counts(source: SourceId, names: readonly string[]): Promise<Record<string, number>> {
    if (names.length === 0) {
      return {};
    }

    try {
      const found: Record<string, number> = {};

      for (let at = 0; at < names.length; at += COUNT_BATCH) {
        // oxlint-disable-next-line no-await-in-loop
        const rows = await this.db
          .select({ name: tags.name, postCount: tags.postCount })
          .from(tags)
          .where(
            and(eq(tags.source, source), inArray(tags.name, names.slice(at, at + COUNT_BATCH)))
          );

        for (const row of rows) {
          found[row.name] = row.postCount;
        }
      }

      return found;
    } catch (error) {
      this.log.warn({
        msg: "catalog unreadable, counts left to the Source",
        source,
        error: String(error),
      });

      return {};
    }
  }

  /**
   * Aliases and the implication closure of the names, from the catalog. Null when it cannot answer: no complete sweep
   * in the last 48 hours, or the catalog cannot be read. `deferred` says an implication younger than seven days
   * touches these names and was left out, so a caller that still cannot fit may ask the Source once.
   */
  async relations(
    source: SourceId,
    names: readonly string[]
  ): Promise<(TagRelations & { deferred: boolean }) | null> {
    try {
      const [sweep] = await this.db
        .select({ oldest: min(tagRelations.updatedAt) })
        .from(tagRelations)
        .where(eq(tagRelations.source, source));

      if (!sweep?.oldest || Date.now() - sweep.oldest.getTime() > RELATIONS_FRESH_MS) {
        return null;
      }

      const aliasRows =
        names.length === 0
          ? []
          : await this.db
              .select({ from: tagRelations.antecedent, to: tagRelations.consequent })
              .from(tagRelations)
              .where(
                and(
                  eq(tagRelations.source, source),
                  eq(tagRelations.kind, "alias"),
                  inArray(tagRelations.antecedent, [...names])
                )
              );
      const aliases = Object.fromEntries(aliasRows.map((row) => [row.from, row.to]));
      const canonical = uniq(names.map((name) => aliases[name] ?? name));

      if (canonical.length === 0) {
        return { aliases, implications: {}, deferred: false };
      }

      const trusted = new Date(Date.now() - IMPLICATION_TRUST_MS);
      // `union` (not `all`) drops a repeated pair, and the depth bound ends a cycle.
      const walked = await this.db.execute<{ root: string; name: string }>(sql`
        with recursive walk(root, name, depth) as (
          select n, n, 0 from (values ${sql.join(
            canonical.map((name) => sql`(${name}::text)`),
            sql`, `
          )}) as roots(n)
          union
          select walk.root, r.consequent, walk.depth + 1
          from walk
          join tag_relations r
            on r.source = ${source} and r.kind = 'implication' and r.antecedent = walk.name
          where r.created_at <= ${trusted.toISOString()}::timestamptz and walk.depth < ${CLOSURE_DEPTH}
        )
        select distinct root, name from walk where depth > 0
      `);
      const implications: Record<string, string[]> = {};

      for (const { root, name } of walked.rows) {
        (implications[root] ??= []).push(name);
      }

      const reach = uniq([...canonical, ...walked.rows.map((row) => row.name)]);
      const [young] = await this.db
        .select({ one: sql<number>`1` })
        .from(tagRelations)
        .where(
          and(
            eq(tagRelations.source, source),
            eq(tagRelations.kind, "implication"),
            inArray(tagRelations.antecedent, reach),
            sql`${tagRelations.createdAt} > ${trusted}`
          )
        )
        .limit(1);

      return { aliases, implications, deferred: young !== undefined };
    } catch (error) {
      this.log.warn({
        msg: "catalog unreadable, relations left to the Source",
        source,
        error: String(error),
      });

      return null;
    }
  }

  /** The same posts with their `general` tags given the catalog's category, and unknown counts filled. */
  async dress<T extends { tags: Tag[] }>(source: SourceId, posts: readonly T[]): Promise<T[]> {
    const names = new Set<string>();

    for (const post of posts) {
      for (const tag of post.tags) {
        if (tag.category === "general" || tag.postCount === null) {
          names.add(tag.name);
        }
      }
    }

    if (names.size === 0) {
      return [...posts];
    }

    let known: Map<string, Pick<Tag, "category" | "postCount">>;

    try {
      const rows = await this.db
        .select({ name: tags.name, category: tags.category, postCount: tags.postCount })
        .from(tags)
        .where(and(eq(tags.source, source), inArray(tags.name, [...names])));

      known = new Map(rows.map((row) => [row.name, row]));
    } catch (error) {
      this.log.warn({
        msg: "catalog unreadable, tags left as the Source gave them",
        source,
        error: String(error),
      });

      return [...posts];
    }

    return posts.map((post) => ({
      ...post,
      tags: post.tags.map((tag) => {
        const row = known.get(tag.name);

        return row
          ? {
              ...tag,
              category: tag.category === "general" ? row.category : tag.category,
              postCount: tag.postCount ?? row.postCount,
            }
          : tag;
      }),
    }));
  }
}
