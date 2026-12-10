import type {
  ActionKind,
  ActionOrigin,
  ApiErrorCode,
  AuditAction,
  CollectionItemStatus,
  CollectionKind,
  FollowKind,
  FollowState,
  HistoryImportState,
  PermissionConditions,
  PermissionEffect,
  Preferences,
  SyncState,
  TagCategory,
  TasteTag,
  VoteReason,
} from "@unibooru/schemas";
import type { SourcePost } from "../sources/adapter";
import type { FeedArm } from "../taste/taste.service";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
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
    /** `import`: read from the Source's own history, not made here. An import may remove these again; it never touches `local` rows. */
    origin: text("origin").$type<ActionOrigin>().notNull().default("local"),
    /** When an import last found this rating on the Source. An imported row a finished pass did not see was removed there. */
    importSeenAt: timestamp("import_seen_at"),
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
    /** Which ranking the feed used (see `FOR_YOU_CONTROL_SHARE`). Null for Posts served before arms existed. */
    arm: text("arm").$type<FeedArm>(),
    servedAt: timestamp("served_at").notNull().defaultNow(),
    /** The Post's tags when it was served, so a Post that was shown and never rated can still be learned from. */
    tags: jsonb("tags").$type<TasteTag[]>(),
    /** When the Account's page first reported the Post on screen. Served is not seen: null means it may never have been looked at. */
    seenAt: timestamp("seen_at"),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.postId] })]
);

/**
 * One Account's import of its own history (Favorites and Votes) from one Source, as a resumable job. A row exists
 * once an import was asked for. `kindIndex` and `cursor` say where the pass stands, so a crash or restart carries on
 * from the last page read. `nextRunAt` paces the job and doubles as its lease while a worker reads a page.
 */
export const historyImports = pgTable(
  "history_imports",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    state: text("state").$type<HistoryImportState>().notNull(),
    kindIndex: integer("kind_index").notNull().default(0),
    cursor: text("cursor"),
    /** Ratings read in the current pass. */
    read: integer("read").notNull().default(0),
    /** Ratings the last finished pass read. */
    total: integer("total"),
    passStartedAt: timestamp("pass_started_at", { withTimezone: true }).notNull().defaultNow(),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    keepSynced: boolean("keep_synced").notNull().default(true),
    lastError: text("last_error").$type<ApiErrorCode>(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.source] }), index("history_imports_due_idx").on(table.state, table.nextRunAt)]
);

/**
 * The Tag catalog (ADR 0014): one row per tag per Source, copied by the Catalog refresh. Only tags with Posts are
 * kept. It answers display and ranking, never a number that is shown as a fact, and a missing row means "ask the Source".
 */
export const tags = pgTable(
  "tags",
  {
    source: text("source").notNull(),
    name: text("name").notNull(),
    category: text("category").$type<TagCategory>().notNull(),
    postCount: integer("post_count").notNull(),
    /** The Source's own category, where it has more kinds than ours. */
    sourceCategory: text("source_category"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    /** Last refresh that saw the tag; a full rescan removes the rows an older refresh left. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.source, table.name] })]
);

/**
 * Danbooru's active aliases and implications (ADR 0014), copied by the Catalog refresh. Unfiltered: an old name is
 * what a reader types. `createdAt` is the Source's own, which decides whether an implication is trusted yet.
 */
export const tagRelations = pgTable(
  "tag_relations",
  {
    source: text("source").notNull(),
    kind: text("kind").$type<"alias" | "implication">().notNull(),
    antecedent: text("antecedent").notNull(),
    consequent: text("consequent").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Last sweep that saw the edge; the oldest row dates the last complete sweep. */
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.source, table.kind, table.antecedent, table.consequent] })]
);

export type CatalogSweepStatus = "running" | "waiting" | "done";

/**
 * Where a paced Catalog refresh stands, one row per Source (ADR 0014). `cursor` is the Source's own position, so a
 * restart resumes there instead of from the start. Rows the sweep wrote carry `startedAt` as their stamp, and what
 * is still older when the sweep completes is pruned.
 */
export const catalogSweeps = pgTable("catalog_sweeps", {
  source: text("source").primaryKey(),
  cursor: text("cursor"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  lastProgressAt: timestamp("last_progress_at", { withTimezone: true }).notNull().defaultNow(),
  pagesDone: integer("pages_done").notNull().default(0),
  status: text("status").$type<CatalogSweepStatus>().notNull(),
  /** When the next burst may run; a trigger before then changes nothing. */
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error").$type<ApiErrorCode>(),
});

/** A named bundle of permissions. System roles are seeded by migration and never edited at runtime. */
export const role = pgTable("role", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  system: boolean("system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** What a role allows or denies. `action` and `resource` must name a permission catalog entry. */
export const rolePermission = pgTable(
  "role_permission",
  {
    roleKey: text("role_key")
      .notNull()
      .references(() => role.key, { onDelete: "cascade" }),
    action: text("action").notNull(),
    resource: text("resource").notNull(),
    effect: text("effect").$type<PermissionEffect>().notNull(),
    conditions: jsonb("conditions").$type<PermissionConditions>(),
  },
  (table) => [
    primaryKey({ columns: [table.roleKey, table.action, table.resource, table.effect] }),
    check("role_permission_effect_check", sql`${table.effect} in ('allow', 'deny')`),
  ]
);

/** A role held by an Account, until `expiresAt` when set. `member` is implicit and never has a row. */
export const accountRole = pgTable(
  "account_role",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleKey: text("role_key")
      .notNull()
      .references(() => role.key, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
    reason: text("reason"),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.roleKey] }), index("account_role_role_idx").on(table.roleKey)]
);

/** A permission allowed or denied to one Account directly, on top of its roles. */
export const accountPermission = pgTable(
  "account_permission",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    resource: text("resource").notNull(),
    effect: text("effect").$type<PermissionEffect>().notNull(),
    conditions: jsonb("conditions").$type<PermissionConditions>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    grantedBy: text("granted_by").references(() => user.id, { onDelete: "set null" }),
    reason: text("reason"),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.action, table.resource] }),
    check("account_permission_effect_check", sql`${table.effect} in ('allow', 'deny')`),
  ]
);

/**
 * One row, bumped in the same transaction as every policy write. Compiled abilities are cached per version, so a
 * bump revokes on the next request; locking the row also serializes policy writes.
 */
export const authzVersion = pgTable(
  "authz_version",
  {
    id: smallint("id").primaryKey().default(1),
    version: bigint("version", { mode: "number" }).notNull().default(0),
  },
  (table) => [check("authz_version_single_row", sql`${table.id} = 1`)]
);

/**
 * Append-only: a trigger refuses UPDATE, DELETE and TRUNCATE. No foreign keys, so deleting an Account keeps the
 * trail of what it did and what was done to it. A null actor is the system (bootstrap, expiry sweep).
 */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorId: text("actor_id"),
    action: text("action").$type<AuditAction>().notNull(),
    target: text("target"),
    before: jsonb("before"),
    after: jsonb("after"),
    reason: text("reason"),
    requestId: text("request_id"),
  },
  (table) => [
    index("admin_audit_at_idx").on(table.at),
    index("admin_audit_actor_idx").on(table.actorId, table.at),
    index("admin_audit_action_idx").on(table.action, table.at),
  ]
);

/** An instance setting changed at runtime. A missing row means the env seed or the code default applies. */
export const instanceSetting = pgTable("instance_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
