import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { SourceError } from "../sources/errors";
import type { ViewerRequest } from "./viewer";
import { inMilliseconds, inSeconds, TIME_UNIT } from "../platform/duration";

export type RateRule = {
  name: string;
  max: number;
  windowSeconds: number;
  /**
   * Who a hit is counted against. Default `account` (signed-in only); `client` is the caller's address, for routes
   * anonymous visitors may use; `viewer` is the Account when signed in and the address otherwise.
   */
  by?: "account" | "client" | "viewer";
};

/** Counts hits per (rule, Account). A Redis-backed store can replace the in-memory one without touching callers. */
export type UserRateStore = {
  /** Records one hit and returns how many seconds to wait, or 0 when it is allowed. */
  hit(key: string, rule: RateRule, now: number): Promise<number>;
};

export const USER_RATE_STORE = Symbol("USER_RATE_STORE");
const RATE_RULE = "unibooru:rate-rule";

/** The caller's address: the first entry of the header the trusted proxy sets, else the socket's. */
export function clientAddress(request: FastifyRequest, ipHeader: string): string {
  const forwarded = request.headers[ipHeader.toLowerCase()];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();

  return first === undefined || first === "" ? request.ip : first;
}

/** Marks a route as limited per Account: `@UserRateLimit({ name: "preferences", max: 30, windowSeconds: 60 })`. */
export const UserRateLimit = (rule: RateRule) => SetMetadata(RATE_RULE, rule);

/** Opts a route or controller out of every limit, including the per-address baseline: probes, the metrics scrape, media streams (a Range seek is many requests). */
export const SkipRateLimit = () => SetMetadata(RATE_RULE, null);

const PRUNE_AT = 5000;

export class MemoryUserRateStore implements UserRateStore {
  private readonly windows = new Map<string, { resetAt: number; count: number }>();

  hit(key: string, rule: RateRule, now: number): Promise<number> {
    const current = this.windows.get(key);

    // Per-address rules mean one key per visitor: drop the windows that have closed before the map grows without bound.
    if (this.windows.size >= PRUNE_AT) {
      for (const [name, window] of this.windows) {
        if (window.resetAt <= now) {
          this.windows.delete(name);
        }
      }
    }

    if (!current || current.resetAt <= now) {
      this.windows.set(key, { resetAt: now + inMilliseconds(rule.windowSeconds, TIME_UNIT.SECOND), count: 1 });

      return Promise.resolve(0);
    }

    current.count += 1;

    return Promise.resolve(
      current.count > rule.max ? Math.ceil(inSeconds(current.resetAt - now, TIME_UNIT.MILLISECOND)) : 0
    );
  }
}

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(USER_RATE_STORE) private readonly store: UserRateStore,
    @Inject(ENV) private readonly env: Pick<Env, "AUTH_IP_HEADER" | "GLOBAL_RATE_LIMIT_PER_MINUTE">
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const marked = this.reflector.getAllAndOverride<RateRule | null | undefined>(RATE_RULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    // A route with no rule of its own still answers to the baseline per address, so no route is unmetered by accident.
    const rule =
      marked === undefined && this.env.GLOBAL_RATE_LIMIT_PER_MINUTE > 0
        ? ({ name: "global", max: this.env.GLOBAL_RATE_LIMIT_PER_MINUTE, windowSeconds: 60, by: "client" } satisfies RateRule)
        : (marked ?? undefined);
    const request = context.switchToHttp().getRequest<ViewerRequest>();
    const address = () => clientAddress(request, this.env.AUTH_IP_HEADER);
    const account = request.viewer?.account?.id;
    const who = rule?.by === "client" ? address() : rule?.by === "viewer" ? (account ? `account:${account}` : `client:${address()}`) : account;

    if (!rule || !who) {
      return true;
    }

    const wait = await this.store.hit(`${rule.name}:${who}`, rule, Date.now());

    if (wait > 0) {
      throw new SourceError("too_many_requests", "Slow down a little.", {
        retryAfterSeconds: wait,
      });
    }

    return true;
  }
}
