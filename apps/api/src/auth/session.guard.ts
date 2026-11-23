import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { fromNodeHeaders } from "better-auth/node";

import { sessionIdOf } from "../credentials/credential-cookie";
import { SourceError } from "../sources/errors";
import type { Auth } from "./auth";
import { AUTH } from "./tokens";
import { REQUIRE_SESSION, type ViewerRequest } from "./viewer";

/**
 * Resolves the Better Auth session cookie into `request.viewer` on every request. A route is anonymous-friendly
 * unless it carries `@RequireSession()`.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(Reflector) private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ViewerRequest>();

    const credentialSession = sessionIdOf(request.headers.cookie);

    if (credentialSession) {
      request.viewer = { account: null, credentialSession };
    }

    if (request.headers.cookie) {
      const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });

      if (session) {
        const { id, email, emailVerified, username } = session.user;

        request.viewer = {
          account: { id, email, emailVerified, username: username ?? email },
          credentialSession,
        };
      }
    }

    if (!request.viewer?.account && this.reflector.get<boolean>(REQUIRE_SESSION, context.getHandler())) {
      throw new SourceError("unauthorized", "Log in to do this.");
    }

    return true;
  }
}
