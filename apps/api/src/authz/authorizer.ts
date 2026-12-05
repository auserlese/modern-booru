import { subject as asSubject } from "@casl/ability";
import { Inject, Injectable } from "@nestjs/common";
import {
  abilityFromRules,
  type AppAbility,
  type PermissionAction,
  type PermissionResource,
  type Permissions,
} from "@unibooru/schemas";

import { compileRules } from "./compile";
import { PolicyStore } from "./policy-store";
import type { Principal } from "./principal";

type Compiled = Permissions & { ability: AppAbility; validUntil: number };

const MAX_CACHED = 10_000;
const NOBODY = abilityFromRules([]);

/**
 * The one decision point. Deny by default, an explicit deny beats any allow, expired grants count for nothing.
 * A Principal's compiled ability is reused while the policy version is unchanged and no grant in it has expired,
 * so a policy write takes effect on the next request in every process.
 */
@Injectable()
export class Authorizer {
  private readonly cache = new Map<string, Compiled>();

  constructor(@Inject(PolicyStore) private readonly store: PolicyStore) {}

  /** Nobody (a visitor, or a token while tokens have no policy rows) gets no rules at version 0, without a database read. */
  async permissionsFor(principal: Principal | null): Promise<Compiled> {
    if (!principal || principal.kind === "service-token") {
      return { version: 0, rules: [], ability: NOBODY, validUntil: Infinity };
    }

    const version = await this.store.version();
    const key = `${principal.kind}:${principal.id}`;
    const now = Date.now();
    const cached = this.cache.get(key);

    if (cached?.version === version && cached.validUntil > now) {
      return cached;
    }

    const { rules, validUntil } = compileRules(await this.store.grantsFor(principal.id, new Date(now)), principal.id, now);
    const compiled = { version, rules, validUntil, ability: abilityFromRules(rules) };

    this.cache.delete(key);

    const oldest = this.cache.keys().next();

    if (this.cache.size >= MAX_CACHED && !oldest.done) {
      this.cache.delete(oldest.value);
    }

    this.cache.set(key, compiled);

    return compiled;
  }

  async can<R extends PermissionResource>(
    principal: Principal | null,
    action: PermissionAction<R>,
    resource: R,
    fields?: Record<string, unknown>
  ): Promise<boolean> {
    const { ability } = await this.permissionsFor(principal);

    return fields ? ability.can(action, asSubject(resource, { ...fields })) : ability.can(action, resource);
  }
}
