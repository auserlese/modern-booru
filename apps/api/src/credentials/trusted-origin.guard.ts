import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { FastifyRequest } from "fastify";

import { authLocation } from "../auth/auth";
import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { SourceError } from "../sources/errors";

/**
 * The CSRF defence for routes that change state behind a cookie: the request must name an Origin we trust, the
 * same list Better Auth checks its own routes against (the public URL's origin and `CORS_ORIGINS`). A missing
 * Origin is refused too; browsers always send one on a cross-origin write, and our own pages send it as well.
 */
@Injectable()
export class TrustedOriginGuard implements CanActivate {
  private readonly trusted: Set<string>;

  constructor(@Inject(ENV) env: Pick<Env, "AUTH_PUBLIC_URL" | "CORS_ORIGINS">) {
    this.trusted = new Set([authLocation(env.AUTH_PUBLIC_URL).origin, ...env.CORS_ORIGINS]);
  }

  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<FastifyRequest>().headers.origin;

    if (!origin || !this.trusted.has(origin)) {
      throw new SourceError("forbidden", "This request did not come from a page of ours.");
    }

    return true;
  }
}
