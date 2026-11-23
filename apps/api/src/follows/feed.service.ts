import { Inject, Injectable } from "@nestjs/common";
import {
  FEED_NEW_COUNT_MAX,
  type FeedItem,
  type FeedPage,
  type FeedSummary,
  type PostId,
  safeRatings,
} from "@nocturne/schemas";
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { Viewer } from "../auth/viewer";
import type { Database } from "../db/db.module";
import { DB } from "../db/tokens";
import { SafeModePolicy } from "../preferences/safe-mode";
import { BlacklistService } from "../personal/blacklist.service";
import { type SourcePost, sourcePostSchema } from "../sources/adapter";
import { SourceError } from "../sources/errors";
import { toMatchable } from "../sources/query-plan";
import { SourcesService } from "../sources/sources.service";

const rowSchema = z.object({
  postId: z.string(),
  postedAt: z.iso.datetime(),
  snapshot: z.unknown(),
  eligible: z.boolean(),
  seen: z.boolean(),
});

const cursorSchema = z.tuple([z.iso.datetime(), z.string().min(1)]);

function decodeCursor(cursor: string): { postedAt: string; postId: string } {
  try {
    const [postedAt, postId] = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));

    return { postedAt, postId };
  } catch {
    throw new SourceError("invalid_cursor", "This page cursor is not valid.");
  }
}

const encodeCursor = (row: { postedAt: string; postId: string }) =>
  Buffer.from(JSON.stringify([row.postedAt, row.postId])).toString("base64url");

/** Upstream rows one request may scan to fill a page that the Blacklist or Safe mode keeps thinning. */
const MAX_SCANS = 4;
const SUMMARY_SCAN = 300;

/**
 * The Following tab: the union of an Account's follows, a Post once however many follows reach it, newest
 * first across Sources. The Blacklist and Safe mode are applied here, on the server, on every read.
 */
@Injectable()
export class FeedService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(SourcesService) private readonly sources: SourcesService,
    @Inject(SafeModePolicy) private readonly safeMode: SafeModePolicy,
    @Inject(BlacklistService) private readonly blacklist: BlacklistService
  ) {}

  private async rows(
    accountId: string,
    { after, limit, onlyNew }: { after: { postedAt: string; postId: string } | null; limit: number; onlyNew: boolean }
  ) {
    const result = await this.db.execute(sql`
      select fi.post_id as "postId",
        to_char(max(fi.posted_at) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "postedAt",
        (array_agg(fi.snapshot order by fi.native_id desc))[1] as snapshot,
        coalesce(bool_or(f.since_id is not null and fi.native_id > f.since_id), false) as eligible,
        coalesce(bool_or(s.post_id is not null), false) as seen
      from feed_items fi
      join follows f on f.target_id = fi.target_id
      left join feed_seen s on s.user_id = f.user_id and s.post_id = fi.post_id
      where f.user_id = ${accountId}
      group by fi.post_id
      having true
        ${after ? sql`and (max(fi.posted_at), fi.post_id) < (${after.postedAt}::timestamptz, ${after.postId})` : sql``}
        ${onlyNew ? sql`and coalesce(bool_or(f.since_id is not null and fi.native_id > f.since_id), false) and not coalesce(bool_or(s.post_id is not null), false)` : sql``}
      order by max(fi.posted_at) desc, fi.post_id desc
      limit ${limit}`);

    return z.array(rowSchema).parse(result.rows);
  }

  async page(
    viewer: Viewer,
    accountId: string,
    { cursor, limit }: { cursor: string | null; limit: number }
  ): Promise<FeedPage> {
    const safe = await this.safeMode.isSafe(viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const items: FeedItem[] = [];
    let hidden = 0;
    let after = cursor ? decodeCursor(cursor) : null;
    let nextCursor: string | null = null;

    for (let scan = 0; scan < MAX_SCANS; scan++) {
      // Each scan starts where the last stopped.
      // oxlint-disable-next-line no-await-in-loop
      const rows = await this.rows(accountId, { after, limit: limit + 1, onlyNew: false });
      const more = rows.length > limit;
      const taken = more ? rows.slice(0, limit) : rows;

      for (const row of taken) {
        const post = this.parse(row.snapshot);

        if (!post || (safe && !safeRatings.includes(post.rating))) {
          hidden += post ? 1 : 0;
          continue;
        }

        const mark = blacklist.markFor(post.source, toMatchable(post));

        if (mark && blacklist.hides) {
          hidden += 1;
        } else {
          items.push({ post: this.sources.toPost(post, mark), new: row.eligible && !row.seen });
        }
      }

      const last = taken.at(-1);

      nextCursor = more && last ? encodeCursor(last) : null;
      after = last ?? after;

      if (!more || items.length >= limit) {
        break;
      }
    }

    return { items, nextCursor, hidden };
  }

  async summary(viewer: Viewer, accountId: string, followCount: number): Promise<FeedSummary> {
    const safe = await this.safeMode.isSafe(viewer);
    const blacklist = await this.blacklist.forViewer(viewer);
    const rows = await this.rows(accountId, { after: null, limit: SUMMARY_SCAN, onlyNew: true });
    const visible = rows.filter((row) => {
      const post = this.parse(row.snapshot);

      return (
        post !== null &&
        (!safe || safeRatings.includes(post.rating)) &&
        !(blacklist.hides && blacklist.markFor(post.source, toMatchable(post)))
      );
    });

    return { newCount: Math.min(visible.length, FEED_NEW_COUNT_MAX), followCount };
  }

  private parse(snapshot: unknown): SourcePost | null {
    const parsed = sourcePostSchema.safeParse(snapshot);

    return parsed.success ? parsed.data : null;
  }

  /** Marks Posts of the Account's feed as seen. Ids outside it are ignored, so this cannot be used to store arbitrary rows. */
  async markSeen(accountId: string, postIds: readonly PostId[] | "all"): Promise<void> {
    await this.db.execute(sql`
      insert into feed_seen (user_id, post_id)
      select distinct f.user_id, fi.post_id
      from feed_items fi join follows f on f.target_id = fi.target_id
      where f.user_id = ${accountId}
        ${postIds === "all" ? sql`` : sql`and fi.post_id in (${sql.join(postIds.map((id) => sql`${id}`), sql`, `)})`}
      on conflict do nothing`);
  }
}
