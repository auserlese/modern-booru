import { Inject, Injectable } from "@nestjs/common";
import type { AuditAction } from "@unibooru/schemas";

import type { Database } from "../db/db.module";
import { adminAudit } from "../db/schema";
import { DB } from "../db/tokens";
import { RequestContext } from "../platform/request-context";

export type AuditEntry = {
  /** Null when the system acts (bootstrap, expiry sweep). */
  actorId: string | null;
  action: AuditAction;
  target: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

/** Appends to `admin_audit`. Pass the transaction of the change it records, so both land or neither does. */
@Injectable()
export class AuditLog {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(RequestContext) private readonly context: RequestContext
  ) {}

  async record(entry: AuditEntry, db: Pick<Database, "insert"> = this.db) {
    await db.insert(adminAudit).values({
      actorId: entry.actorId,
      action: entry.action,
      target: entry.target,
      before: entry.before ?? null,
      after: entry.after ?? null,
      reason: entry.reason ?? null,
      requestId: this.context.currentId() ?? null,
    });
  }
}
