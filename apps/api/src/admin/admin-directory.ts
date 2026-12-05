import { Inject, Injectable } from "@nestjs/common";
import {
  type AdminRole,
  type AdminUser,
  type AdminUserPage,
  type AuditAction,
  type AuditPage,
  IMPLICIT_ROLE,
  parsePermission,
} from "@unibooru/schemas";
import { and, asc, count, desc, eq, gt, ilike, inArray, isNull, lt, or, type SQL } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { accountPermission, accountRole, adminAudit, role, rolePermission, user } from "../db/schema";
import { DB } from "../db/tokens";
import { SourceError } from "../sources/errors";

const iso = (date: Date | null) => date?.toISOString() ?? null;

/** Escapes `%`, `_` and `\` so a search for them matches them literally. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/** What the admin pages read: Accounts with their roles and grants, roles, and the audit log. */
@Injectable()
export class AdminDirectory {
  constructor(@Inject(DB) private readonly db: Database) {}

  async users(query: { q?: string | undefined; page: number; pageSize: number }): Promise<AdminUserPage> {
    const where = query.q ? or(ilike(user.username, contains(query.q)), ilike(user.email, contains(query.q))) : undefined;
    const [rows, [total]] = await Promise.all([
      this.db
        .select()
        .from(user)
        .where(where)
        .orderBy(asc(user.createdAt), asc(user.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(user).where(where),
    ]);

    return { items: await this.withPolicy(rows), page: query.page, pageSize: query.pageSize, total: total?.total ?? 0 };
  }

  async user(id: string): Promise<AdminUser> {
    const [found] = await this.withPolicy(await this.db.select().from(user).where(eq(user.id, id)));

    if (!found) {
      throw new SourceError("not_found", "No such Account.");
    }

    return found;
  }

  private async withPolicy(rows: (typeof user.$inferSelect)[]): Promise<AdminUser[]> {
    const ids = rows.map((row) => row.id);
    const [roles, grants] =
      ids.length === 0
        ? [[], []]
        : await Promise.all([
            this.db.select().from(accountRole).where(inArray(accountRole.accountId, ids)).orderBy(asc(accountRole.roleKey)),
            this.db
              .select()
              .from(accountPermission)
              .where(inArray(accountPermission.accountId, ids))
              .orderBy(asc(accountPermission.resource), asc(accountPermission.action)),
          ]);

    return rows.map((row) => ({
      id: row.id,
      username: row.username ?? row.email,
      email: row.email,
      emailVerified: row.emailVerified,
      createdAt: row.createdAt.toISOString(),
      roles: roles
        .filter((assignment) => assignment.accountId === row.id)
        .map((assignment) => ({
          role: assignment.roleKey,
          expiresAt: iso(assignment.expiresAt),
          grantedBy: assignment.grantedBy,
          reason: assignment.reason,
          grantedAt: assignment.grantedAt.toISOString(),
        })),
      grants: grants
        .filter((grant) => grant.accountId === row.id)
        .flatMap((grant) => {
          const permission = parsePermission(grant.action, grant.resource)?.key;

          return permission
            ? [
                {
                  permission,
                  effect: grant.effect,
                  expiresAt: iso(grant.expiresAt),
                  grantedBy: grant.grantedBy,
                  reason: grant.reason,
                  grantedAt: grant.grantedAt.toISOString(),
                },
              ]
            : [];
        }),
    }));
  }

  async roles(): Promise<AdminRole[]> {
    const now = new Date();
    const [roles, permissions, holders] = await Promise.all([
      this.db.select().from(role).orderBy(asc(role.createdAt), asc(role.key)),
      this.db.select().from(rolePermission),
      this.db
        .select({ roleKey: accountRole.roleKey, holders: count() })
        .from(accountRole)
        .where(or(isNull(accountRole.expiresAt), gt(accountRole.expiresAt, now)))
        .groupBy(accountRole.roleKey),
    ]);

    return roles.map((row) => ({
      key: row.key,
      name: row.name,
      system: row.system,
      permissions: permissions
        .filter((permission) => permission.roleKey === row.key)
        .flatMap(({ action, resource, effect, conditions }) => {
          const permission = parsePermission(action, resource)?.key;

          return permission ? [{ permission, effect, conditions }] : [];
        }),
      holders: row.key === IMPLICIT_ROLE ? null : (holders.find((held) => held.roleKey === row.key)?.holders ?? 0),
    }));
  }

  async audit(query: { actor?: string | undefined; action?: AuditAction | undefined; cursor?: string | undefined; limit: number }): Promise<AuditPage> {
    const filters: SQL[] = [];

    if (query.actor) {
      filters.push(eq(adminAudit.actorId, query.actor));
    }

    if (query.action) {
      filters.push(eq(adminAudit.action, query.action));
    }

    if (query.cursor) {
      filters.push(lt(adminAudit.id, Number(query.cursor)));
    }

    const rows = await this.db
      .select({ entry: adminAudit, actorUsername: user.username })
      .from(adminAudit)
      .leftJoin(user, eq(user.id, adminAudit.actorId))
      .where(and(...filters))
      .orderBy(desc(adminAudit.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);

    return {
      items: page.map(({ entry, actorUsername }) => ({
        id: String(entry.id),
        at: entry.at.toISOString(),
        actorId: entry.actorId,
        actorUsername,
        action: entry.action,
        target: entry.target,
        before: entry.before,
        after: entry.after,
        reason: entry.reason,
        requestId: entry.requestId,
      })),
      nextCursor: rows.length > query.limit ? String(page.at(-1)?.entry.id) : null,
    };
  }
}
