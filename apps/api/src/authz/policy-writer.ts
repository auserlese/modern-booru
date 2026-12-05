import { Inject, Injectable } from "@nestjs/common";
import {
  IMPLICIT_ROLE,
  OWNER_ROLE,
  type PermissionEffect,
  type PermissionKey,
  parsePermission,
  permissionEntry,
} from "@unibooru/schemas";
import { and, count, eq, gt, isNull, lte, or, sql } from "drizzle-orm";

import type { Database } from "../db/db.module";
import { accountPermission, accountRole, authzVersion, role, rolePermission, user } from "../db/schema";
import { DB } from "../db/tokens";
import { SourceError } from "../sources/errors";
import { AuditLog } from "./audit-log";
import { Authorizer } from "./authorizer";
import type { Principal } from "./principal";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type RoleChange = { expiresAt: Date | null; reason: string };
export type GrantChange = { effect: PermissionEffect; expiresAt: Date | null; reason: string };

const live = (expiresAt: typeof accountRole.expiresAt, now: Date) => or(isNull(expiresAt), gt(expiresAt, now));

/**
 * Every write to the policy store. Each one runs in a transaction that first bumps `authz_version` (taking its row
 * lock, so policy writes run one at a time and the last-owner count cannot race) and appends the audit row, so the
 * change, the revocation of every cached ability and the trail land together or not at all.
 */
@Injectable()
export class PolicyWriter {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(Authorizer) private readonly authorizer: Authorizer,
    @Inject(AuditLog) private readonly audit: AuditLog
  ) {}

  private write<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx
        .update(authzVersion)
        .set({ version: sql`${authzVersion.version} + 1` })
        .where(eq(authzVersion.id, 1));

      return work(tx);
    });
  }

  /** No privilege escalation: an actor hands out or takes away only what it holds itself. */
  private async assertHolds(actor: Principal, permissions: PermissionKey[]) {
    const { ability } = await this.authorizer.permissionsFor(actor);
    const missing = permissions.filter((key) => {
      const { action, resource } = permissionEntry(key);

      return !ability.can(action, resource);
    });

    if (missing.length > 0) {
      throw new SourceError("forbidden", `You can only hand out what you hold yourself (missing ${missing.join(", ")}).`);
    }
  }

  private async assertAccount(tx: Transaction, accountId: string) {
    const [found] = await tx.select({ id: user.id }).from(user).where(eq(user.id, accountId));

    if (!found) {
      throw new SourceError("not_found", "No such Account.");
    }
  }

  private async roleAllows(tx: Transaction, roleKey: string): Promise<PermissionKey[]> {
    const [found] = await tx.select({ key: role.key }).from(role).where(eq(role.key, roleKey));

    if (!found || roleKey === IMPLICIT_ROLE) {
      throw new SourceError("not_found", roleKey === IMPLICIT_ROLE ? "Every Account holds member already." : "No such role.");
    }

    const rows = await tx
      .select({ action: rolePermission.action, resource: rolePermission.resource })
      .from(rolePermission)
      .where(and(eq(rolePermission.roleKey, roleKey), eq(rolePermission.effect, "allow")));

    return rows.flatMap((row) => parsePermission(row.action, row.resource)?.key ?? []);
  }

  /** At least one owner whose role never expires must remain, so the instance can always be administered. */
  private async assertOwnerRemains(tx: Transaction) {
    const [row] = await tx
      .select({ owners: count() })
      .from(accountRole)
      .where(and(eq(accountRole.roleKey, OWNER_ROLE), isNull(accountRole.expiresAt)));

    if ((row?.owners ?? 0) === 0) {
      throw new SourceError("conflict", "This would leave the instance without a permanent owner.");
    }
  }

  async assignRole(actor: Principal, accountId: string, roleKey: string, change: RoleChange) {
    await this.write(async (tx) => {
      await this.assertAccount(tx, accountId);
      await this.assertHolds(actor, await this.roleAllows(tx, roleKey));

      const [before] = await tx
        .select()
        .from(accountRole)
        .where(and(eq(accountRole.accountId, accountId), eq(accountRole.roleKey, roleKey)));
      const values = { expiresAt: change.expiresAt, grantedBy: actor.id, reason: change.reason, grantedAt: new Date() };
      const [after] = await tx
        .insert(accountRole)
        .values({ accountId, roleKey, ...values })
        .onConflictDoUpdate({ target: [accountRole.accountId, accountRole.roleKey], set: values })
        .returning();

      if (roleKey === OWNER_ROLE && before?.expiresAt === null) {
        await this.assertOwnerRemains(tx);
      }

      await this.audit.record(
        { actorId: actor.id, action: "role.assign", target: accountId, before: before ?? null, after, reason: change.reason },
        tx
      );
    });
  }

  async revokeRole(actor: Principal, accountId: string, roleKey: string, reason: string | null) {
    await this.write(async (tx) => {
      await this.assertHolds(actor, await this.roleAllows(tx, roleKey));

      const [before] = await tx
        .delete(accountRole)
        .where(and(eq(accountRole.accountId, accountId), eq(accountRole.roleKey, roleKey)))
        .returning();

      if (!before) {
        throw new SourceError("not_found", "The Account does not hold this role.");
      }

      if (roleKey === OWNER_ROLE) {
        await this.assertOwnerRemains(tx);
      }

      await this.audit.record({ actorId: actor.id, action: "role.revoke", target: accountId, before, after: null, reason }, tx);
    });
  }

  async grantPermission(actor: Principal, accountId: string, permission: PermissionKey, change: GrantChange) {
    await this.write(async (tx) => {
      await this.assertAccount(tx, accountId);
      await this.assertHolds(actor, [permission]);

      const { action, resource } = permissionEntry(permission);
      const match = and(
        eq(accountPermission.accountId, accountId),
        eq(accountPermission.action, action),
        eq(accountPermission.resource, resource)
      );
      const [before] = await tx.select().from(accountPermission).where(match);
      const values = {
        effect: change.effect,
        expiresAt: change.expiresAt,
        grantedBy: actor.id,
        reason: change.reason,
        grantedAt: new Date(),
      };
      const [after] = await tx
        .insert(accountPermission)
        .values({ accountId, action, resource, ...values })
        .onConflictDoUpdate({
          target: [accountPermission.accountId, accountPermission.action, accountPermission.resource],
          set: values,
        })
        .returning();

      await this.audit.record(
        { actorId: actor.id, action: "permission.grant", target: accountId, before: before ?? null, after, reason: change.reason },
        tx
      );
    });
  }

  async revokePermission(actor: Principal, accountId: string, permission: PermissionKey, reason: string | null) {
    await this.write(async (tx) => {
      await this.assertHolds(actor, [permission]);

      const { action, resource } = permissionEntry(permission);
      const [before] = await tx
        .delete(accountPermission)
        .where(
          and(
            eq(accountPermission.accountId, accountId),
            eq(accountPermission.action, action),
            eq(accountPermission.resource, resource)
          )
        )
        .returning();

      if (!before) {
        throw new SourceError("not_found", "The Account has no direct grant of this permission.");
      }

      await this.audit.record(
        { actorId: actor.id, action: "permission.revoke", target: accountId, before, after: null, reason },
        tx
      );
    });
  }

  /** Makes the Account the owner when the instance has none; otherwise changes nothing. */
  async bootstrapOwner(accountId: string): Promise<void> {
    await this.write(async (tx) => {
      const now = new Date();
      const [existing] = await tx
        .select({ accountId: accountRole.accountId })
        .from(accountRole)
        .where(and(eq(accountRole.roleKey, OWNER_ROLE), live(accountRole.expiresAt, now)))
        .limit(1);

      if (existing) {
        return;
      }

      const [after] = await tx
        .insert(accountRole)
        .values({ accountId, roleKey: OWNER_ROLE, reason: "ADMIN_EMAILS bootstrap" })
        .onConflictDoUpdate({ target: [accountRole.accountId, accountRole.roleKey], set: { expiresAt: null } })
        .returning();

      await this.audit.record(
        { actorId: null, action: "owner.bootstrap", target: accountId, after, reason: "ADMIN_EMAILS bootstrap" },
        tx
      );
    });
  }

  /** Deletes expired role assignments and grants. Bumps the version only when it removed something. */
  async sweepExpired(now = new Date()): Promise<number> {
    return this.db.transaction(async (tx) => {
      const roles = await tx.delete(accountRole).where(lte(accountRole.expiresAt, now)).returning();
      const grants = await tx.delete(accountPermission).where(lte(accountPermission.expiresAt, now)).returning();

      if (roles.length + grants.length === 0) {
        return 0;
      }

      await tx
        .update(authzVersion)
        .set({ version: sql`${authzVersion.version} + 1` })
        .where(eq(authzVersion.id, 1));

      await Promise.all(
        [...roles, ...grants].map((before) =>
          this.audit.record({ actorId: null, action: "grant.expire", target: before.accountId, before, after: null }, tx)
        )
      );

      return roles.length + grants.length;
    });
  }
}
