import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import {
  instanceSettings,
  type PutSetting,
  type SettingKey,
  type SettingState,
  type SettingValues,
  settingKeys,
  settingValuesSchema,
  permissionEntry,
} from "@unibooru/schemas";
import { eq } from "drizzle-orm";
import { ZodValidationException } from "nestjs-zod";

import type { Viewer } from "../auth/viewer";
import { AuditLog } from "../authz/audit-log";
import { Authorizer } from "../authz/authorizer";
import { isFresh } from "../authz/authz.guard";
import { principalOf } from "../authz/principal";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import type { Database } from "../db/db.module";
import { instanceSetting } from "../db/schema";
import { DB } from "../db/tokens";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { SourceError } from "../sources/errors";
import type { SettingsBus } from "./settings-bus";
import { SETTINGS_BUS } from "./tokens";

type Row = typeof instanceSetting.$inferSelect;

/** Backstop for a pub/sub message that never arrived. */
const TTL_MS = inMilliseconds(30, TIME_UNIT.SECOND);

/**
 * Instance settings, resolved as database value, else the environment seed, else the registry default. Rows are cached
 * per process and dropped when any process publishes a change, with a short TTL behind that.
 */
@Injectable()
export class InstanceSettings implements OnApplicationShutdown {
  private cache: { rows: Map<string, Row>; loadedAt: number } | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    @Inject(SETTINGS_BUS) private readonly bus: SettingsBus,
    @Inject(Authorizer) private readonly authorizer: Authorizer,
    @Inject(AuditLog) private readonly audit: AuditLog
  ) {}

  private async rows(): Promise<Map<string, Row>> {
    this.unsubscribe ??= this.bus.subscribe(() => {
      this.cache = null;
    });

    if (this.cache && Date.now() - this.cache.loadedAt < TTL_MS) {
      return this.cache.rows;
    }

    const loadedAt = Date.now();
    const rows = new Map((await this.db.select().from(instanceSetting)).map((row) => [row.key, row]));

    this.cache = { rows, loadedAt };

    return rows;
  }

  private resolve(key: SettingKey, row: Row | undefined): SettingState {
    const definition = instanceSettings[key];
    const schema = settingValuesSchema.shape[key];
    const stored = row ? schema.safeParse(row.value) : undefined;
    const meta = { key, version: row?.version ?? 0, updatedAt: row?.updatedAt.toISOString() ?? null, updatedBy: row?.updatedBy ?? null };

    // A stored value the current schema rejects (the setting's type changed) falls back as if it were never set.
    if (stored?.success) {
      return { ...meta, value: stored.data, source: "database" };
    }

    const seed = definition.env === null ? undefined : new Map<string, unknown>(Object.entries(this.env)).get(definition.env);

    return seed === undefined
      ? { ...meta, value: definition.default, source: "default" }
      : { ...meta, value: schema.parse(seed), source: "env" };
  }

  async values(): Promise<SettingValues> {
    const rows = await this.rows();

    return settingValuesSchema.parse(Object.fromEntries(settingKeys.map((key) => [key, this.resolve(key, rows.get(key)).value])));
  }

  async get<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
    return (await this.values())[key];
  }

  async list(): Promise<SettingState[]> {
    const rows = await this.rows();

    return settingKeys.map((key) => this.resolve(key, rows.get(key)));
  }

  /** Optimistic: `version` must be the one the admin read, or someone changed it since and this answers 409. */
  async put(viewer: Viewer, key: SettingKey, input: PutSetting): Promise<SettingState> {
    const definition = instanceSettings[key];
    const principal = principalOf(viewer);
    const { action, resource } = permissionEntry(definition.permission);

    if (!principal || !(await this.authorizer.can(principal, action, resource, { key }))) {
      throw new SourceError("forbidden", "You are not allowed to change this setting.");
    }

    if (definition.sensitive && !isFresh(viewer)) {
      throw new SourceError("step_up_required", "Sign in again to change this setting.");
    }

    const parsed = settingValuesSchema.shape[key].safeParse(input.value);

    if (!parsed.success) {
      throw new ZodValidationException(parsed.error);
    }

    const row = await this.db.transaction(async (tx) => {
      const [current] = await tx.select().from(instanceSetting).where(eq(instanceSetting.key, key)).for("update");

      if ((current?.version ?? 0) !== input.version) {
        throw new SourceError("conflict", "Someone changed this setting since you loaded it.");
      }

      const before = this.resolve(key, current);
      const values = { value: parsed.data, version: input.version + 1, updatedBy: principal.id, updatedAt: new Date() };
      // No row to lock on a first write: two admins racing it both pass the version check, and the insert decides.
      const [written] = current
        ? await tx.update(instanceSetting).set(values).where(eq(instanceSetting.key, key)).returning()
        : await tx.insert(instanceSetting).values({ key, ...values }).onConflictDoNothing().returning();

      if (!written) {
        throw new SourceError("conflict", "Someone changed this setting since you loaded it.");
      }

      await this.audit.record(
        {
          actorId: principal.id,
          action: "setting.write",
          target: key,
          before: { value: before.value, source: before.source },
          after: { value: parsed.data },
          reason: input.reason ?? null,
        },
        tx
      );

      return written;
    });

    this.cache = null;
    this.bus.publish();

    return this.resolve(key, row);
  }

  onApplicationShutdown() {
    this.unsubscribe?.();
  }
}
