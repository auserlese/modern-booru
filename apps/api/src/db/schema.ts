import type {
  ActionKind,
  ApiErrorCode,
  CollectionItemStatus,
  CollectionKind,
  FollowKind,
  FollowState,
  Preferences,
  SyncState,
  TasteTag,
  VoteReason,
} from "@unibooru/schemas";
import type { SourcePost } from "../sources/adapter";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// The first four tables are the shape Better Auth's drizzle adapter reads and writes (ADR 0004), plus the
// username plugin's two columns and our `adultConfirmed`. Names stay singular because the adapter maps model
// names to these exports.

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  /** Set once, at sign-up, from the 18+ checkbox. Safe mode can only be turned off when true. */
  adultConfirmed: boolean("adult_confirmed").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("session_user_id_idx").on(table.userId)]
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    /** Argon2id hash for the credential provider. */
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("account_user_id_idx").on(table.userId)]
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)]
);

/** One row per Account. `data` is validated by `preferencesSchema` on every read, so old rows gain new defaults. */
export const preferences = pgTable("preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Preferences>().notNull(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** A named list of Posts. `favorites` is the Account's special one: at most one per Account, made on first use. */
export const collections = pgTable(
  "collections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<CollectionKind>().notNull().default("user"),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("collections_user_id_idx").on(table.userId),
    uniqueIndex("collections_user_name_idx").on(table.userId, sql`lower(${table.name})`),
    uniqueIndex("collections_one_favorites_idx")
      .on(table.userId)
      .where(sql`${table.kind} = 'favorites'`),
  ]
);

/**
 * A Post in a Collection: its composite id and the normalized Post as last read from the Source (`snapshot`),
 * so the item still renders when the Source is slow, rate limited, or no longer has the Post (`gone`).
 */
export const collectionItems = pgTable(
  "collection_items",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    postId: text("post_id").notNull(),
    snapshot: jsonb("snapshot").$type<SourcePost>().notNull(),
    snapshotAt: timestamp("snapshot_at").notNull().defaultNow(),
    status: text("status").$type<CollectionItemStatus>().notNull().default("live"),
    addedAt: timestamp("added_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.postId] }),
    index("collection_items_order_idx").on(table.collectionId, table.addedAt, table.postId),
    index("collection_items_post_idx").on(table.postId),
  ]
);

/** A Blacklist entry: a small Query. A null `source` applies to every Source. */
export const blacklistEntries = pgTable(
  "blacklist_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source"),
    term: text("term").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("blacklist_entries_unique_idx").on(
      table.userId,
      sql`coalesce(${table.source}, '*')`,
      table.term
    ),
  ]
);

export const savedSearches = pgTable(
  "saved_searches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    name: text("name").notNull(),
    q: text("q").notNull(),
    raw: boolean("raw").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("saved_searches_name_idx").on(table.userId, table.source, sql`lower(${table.name})`),
  ]
);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

/**
 * A saved Credential (ADR 0005): the Source's key as AES-256-GCM ciphertext (tag appended), never readable
 * without the master key of `keyVersion`. `userLabel` is the plain login shown as "Connected as ...".
 */
export const credentials = pgTable(
  "credentials",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    userLabel: text("user_label").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    nonce: bytea("nonce").notNull(),
    keyVersion: integer("key_version").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    verifiedAt: timestamp("verified_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.source] })]
);

/**
 * What an Account wants done to a Post on its Source (a Favorite or a Vote), and how far the push got.
 * `value` is the local truth: Favorite 1 or 0, Vote 1, 0 or -1. A job converges the Source to `value`, so
 * running it again changes nothing. `syncedValue` is what the Source last confirmed (null: never).
 */
export const postActions = pgTable(
  "post_actions",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    postId: text("post_id").notNull(),
    kind: text("kind").$type<ActionKind>().notNull(),
    source: text("source").notNull(),
    value: smallint("value").notNull(),
    syncedValue: smallint("synced_value"),
    syncState: text("sync_state").$type<SyncState>().notNull(),
    syncReason: text("sync_reason").$type<ApiErrorCode>(),
    attempts: integer("attempts").notNull().default(0),
    /** The Post's tags when the Account acted, so taste learns from what it saw even after the Source retags. Null: not read yet. */
    tags: jsonb("tags").$type<TasteTag[]>(),
    /** Why a down Vote was cast. Null for anything else, and for votes from before the reason existed (read as "taste"). */
    reason: text("reason").$type<VoteReason>(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    syncedAt: timestamp("synced_at"),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.postId, table.kind] }),
    index("post_actions_sync_idx").on(table.accountId, table.source, table.syncState),
  ]
);

/**
 * One watched search on one Source, however many Accounts follow it: the poller reads it once per interval.
 * `highWater` is the newest native id the poller has seen; null means no poll has finished yet, 0 means the
 * baseline was taken and the Source had nothing. `nextPollAt` also carries the backoff and the lease a worker
 * takes while it polls.
 */
export const followTargets = pgTable(
  "follow_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(),
    key: text("key").notNull(),
    q: text("q").notNull(),
    raw: boolean("raw").notNull().default(false),
    state: text("state").$type<FollowState>().notNull().default("pending"),
    highWater: bigint("high_water", { mode: "number" }),
    failures: integer("failures").notNull().default(0),
    lastError: text("last_error").$type<ApiErrorCode>(),
    polledAt: timestamp("polled_at", { withTimezone: true }),
    nextPollAt: timestamp("next_poll_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("follow_targets_key_idx").on(table.source, table.key),
    index("follow_targets_due_idx").on(table.nextPollAt),
  ]
);

/**
 * An Account's Follow of a target. `sinceId` is the target's high-water mark when the Account followed: only
 * Posts above it count as new. Null while the target's baseline poll is still to come.
 */
export const follows = pgTable(
  "follows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetId: uuid("target_id")
      .notNull()
      .references(() => followTargets.id, { onDelete: "cascade" }),
    kind: text("kind").$type<FollowKind>().notNull(),
    q: text("q").notNull(),
    sinceId: bigint("since_id", { mode: "number" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("follows_user_target_idx").on(table.userId, table.targetId),
    index("follows_target_idx").on(table.targetId),
  ]
);

/** What a target's polls found, newest kept, trimmed to a fixed size. Shared by every Account that follows the target. */
export const feedItems = pgTable(
  "feed_items",
  {
    targetId: uuid("target_id")
      .notNull()
      .references(() => followTargets.id, { onDelete: "cascade" }),
    postId: text("post_id").notNull(),
    nativeId: bigint("native_id", { mode: "number" }).notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
    snapshot: jsonb("snapshot").$type<SourcePost>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.targetId, table.postId] }),
    index("feed_items_recent_idx").on(table.targetId, table.nativeId),
    index("feed_items_post_idx").on(table.postId),
  ]
);

/** Posts an Account opened or marked seen in its feed. Old rows are trimmed by the poller. */
export const feedSeen = pgTable(
  "feed_seen",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    postId: text("post_id").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.postId] }), index("feed_seen_at_idx").on(table.seenAt)]
);

/**
 * A Post the For You feed served to an Account, and whether it was an exploration pick. With `post_actions` it
 * answers how often each kind of pick is liked. The first time a Post was served is kept.
 */
export const forYouPicks = pgTable(
  "for_you_picks",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    postId: text("post_id").notNull(),
    source: text("source").notNull(),
    explore: boolean("explore").notNull(),
    servedAt: timestamp("served_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.postId] })]
);
