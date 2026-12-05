import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";

import { OwnerBootstrap } from "../authz/owner-bootstrap";
import { sessionIdOf } from "../credentials/credential-cookie";
import type { Auth } from "./auth";
import { AUTH } from "./tokens";
import type { ViewerRequest } from "./viewer";

/** Resolves the Better Auth session cookie into `request.viewer` on every request. What the viewer may do is the AuthzGuard's call. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(OwnerBootstrap) private readonly bootstrap: OwnerBootstrap
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ViewerRequest>();

    const credentialSession = sessionIdOf(request.headers.cookie);

    if (credentialSession) {
      request.viewer = { account: null, credentialSession, signedInAt: null };
    }

    if (request.headers.cookie) {
      const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });

      if (session) {
        const { id, email, username, emailVerified } = session.user;

        await this.bootstrap.consider({ id, email, emailVerified });
        request.viewer = {
          account: { id, email, username: username ?? email },
          credentialSession,
          signedInAt: session.session.createdAt,
        };
      }
    }

    return true;
  }
}
