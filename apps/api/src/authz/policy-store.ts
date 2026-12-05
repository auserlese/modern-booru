import { Inject, Injectable } from "@nestjs/common";
import { IMPLICIT_ROLE, parsePermission, type PermissionConditions, type PermissionEffect } from "@unibooru/schemas";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { accountPermission, accountRole, authzVersion, rolePermission } from "../db/schema";
import { DB } from "../db/tokens";
import type { Grant } from "./compile";

type Row = {
  action: string;
  resource: string;
  effect: PermissionEffect;
  conditions: PermissionConditions | null;
  expiresAt: Date | null;
};

type Executor = Pick<Database, "select">;

const toGrants = (rows: Row[]): Grant[] =>
  rows.flatMap(({ action, resource, effect, conditions, expiresAt }) => {
    const entry = parsePermission(action, resource);

    return entry ? [{ permission: entry.key, effect, conditions, expiresAt }] : [];
  });

/** Reads the policy rows. Writes go through `PolicyWriter`, which also bumps the version and audits. */
@Injectable()
export class PolicyStore {
  constructor(@Inject(DB) private readonly db: Database) {}

  async version(db: Executor = this.db): Promise<number> {
    const [row] = await db.select({ version: authzVersion.version }).from(authzVersion).where(eq(authzVersion.id, 1));

    return row?.version ?? 0;
  }

  /** Every role permission and direct grant that reaches the Account, `member` included, minus what has expired. */
  async grantsFor(accountId: string, now = new Date(), db: Executor = this.db): Promise<Grant[]> {
    const fromRoles = db
      .select({
        action: rolePermission.action,
        resource: rolePermission.resource,
        effect: rolePermission.effect,
        conditions: rolePermission.conditions,
        expiresAt: accountRole.expiresAt,
      })
      .from(rolePermission)
      .innerJoin(accountRole, eq(accountRole.roleKey, rolePermission.roleKey))
      .where(and(eq(accountRole.accountId, accountId), or(isNull(accountRole.expiresAt), gt(accountRole.expiresAt, now))));
    const fromMember = db
      .select({
        action: rolePermission.action,
        resource: rolePermission.resource,
        effect: rolePermission.effect,
        conditions: rolePermission.conditions,
        expiresAt: sql<Date | null>`null`,
      })
      .from(rolePermission)
      .where(eq(rolePermission.roleKey, IMPLICIT_ROLE));
    const direct = db
      .select({
        action: accountPermission.action,
        resource: accountPermission.resource,
        effect: accountPermission.effect,
        conditions: accountPermission.conditions,
        expiresAt: accountPermission.expiresAt,
      })
      .from(accountPermission)
      .where(
        and(
          eq(accountPermission.accountId, accountId),
          or(isNull(accountPermission.expiresAt), gt(accountPermission.expiresAt, now))
        )
      );
    const [roles, member, grants] = await Promise.all([fromRoles, fromMember, direct]);

    return toGrants([...roles, ...member, ...grants]);
  }

  /** Policy rows naming a permission the catalog does not have: a code change removed it, or a row was typed in by hand. */
  async orphans(): Promise<string[]> {
    const rows = await this.db
      .select({ action: rolePermission.action, resource: rolePermission.resource })
      .from(rolePermission)
      .union(this.db.select({ action: accountPermission.action, resource: accountPermission.resource }).from(accountPermission));

    return rows.filter((row) => !parsePermission(row.action, row.resource)).map((row) => `${row.resource}:${row.action}`);
  }
}
