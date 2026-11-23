import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { SourceError } from "../sources/errors";
import type { ViewerRequest } from "./viewer";

export type RateRule = { name: string; max: number; windowSeconds: number };

/** Counts hits per (rule, Account). A Redis-backed store can replace the in-memory one without touching callers. */
export type UserRateStore = {
  /** Records one hit and returns how many seconds to wait, or 0 when it is allowed. */
  hit(key: string, rule: RateRule, now: number): Promise<number>;
};

export const USER_RATE_STORE = Symbol("USER_RATE_STORE");
const RATE_RULE = "nocturne:rate-rule";

/** Marks a route as limited per Account: `@UserRateLimit({ name: "preferences", max: 30, windowSeconds: 60 })`. */
export const UserRateLimit = (rule: RateRule) => SetMetadata(RATE_RULE, rule);

export class MemoryUserRateStore implements UserRateStore {
  private readonly windows = new Map<string, { resetAt: number; count: number }>();

  hit(key: string, rule: RateRule, now: number): Promise<number> {
    const current = this.windows.get(key);

    if (!current || current.resetAt <= now) {
      this.windows.set(key, { resetAt: now + rule.windowSeconds * 1000, count: 1 });

      return Promise.resolve(0);
    }

    current.count += 1;

    return Promise.resolve(
      current.count > rule.max ? Math.ceil((current.resetAt - now) / 1000) : 0
    );
  }
}

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(USER_RATE_STORE) private readonly store: UserRateStore
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<RateRule | undefined>(RATE_RULE, context.getHandler());
    const account = context.switchToHttp().getRequest<ViewerRequest>().viewer?.account;

    if (!rule || !account) {
      return true;
    }

    const wait = await this.store.hit(`${rule.name}:${account.id}`, rule, Date.now());

    if (wait > 0) {
      throw new SourceError("too_many_requests", "Slow down a little.", {
        retryAfterSeconds: wait,
      });
    }

    return true;
  }
}
