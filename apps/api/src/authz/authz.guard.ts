import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { type Viewer, type ViewerRequest, viewerOf } from "../auth/viewer";
import { inMilliseconds, TIME_UNIT } from "../platform/duration";
import { SourceError } from "../sources/errors";
import { ACCESS_RULE, ADMIN_API, type AccessRule } from "./access";
import { AuditLog } from "./audit-log";
import { Authorizer } from "./authorizer";
import { principalOf } from "./principal";

export const STEP_UP_WINDOW_MS = inMilliseconds(10, TIME_UNIT.MINUTE);

/** Signed in recently enough for a step-up action: the session was created by a password entry within the window. */
export const isFresh = (viewer: Viewer, now = Date.now()) =>
  viewer.signedInAt !== null && now - viewer.signedInAt.getTime() <= STEP_UP_WINDOW_MS;

/**
 * The enforcement point every route passes. Deny by default: a route with no access rule never runs. Runs after the
 * session guard (which sets the viewer) and the rate limit (so denied attempts still count against it).
 */
@Injectable()
export class AuthzGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Authorizer) private readonly authorizer: Authorizer,
    @Inject(AuditLog) private readonly audit: AuditLog
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_RULE, targets);

    if (!rule) {
      throw new SourceError("forbidden", "This route has no access rule.");
    }

    if (rule.kind === "public") {
      return true;
    }

    const viewer = viewerOf(context.switchToHttp().getRequest<ViewerRequest>());
    const principal = principalOf(viewer);

    if (!principal) {
      throw new SourceError("unauthorized", "Log in to do this.");
    }

    const { permission } = rule;
    const admin = this.reflector.getAllAndOverride<boolean | undefined>(ADMIN_API, targets) === true;
    const allowed =
      (!admin || principal.kind === "account") && (await this.authorizer.can(principal, permission.action, permission.resource));

    if (!allowed) {
      if (admin) {
        await this.audit.record({ actorId: principal.id, action: "access.denied", target: permission.key });
      }

      throw new SourceError("forbidden", "You are not allowed to do this.");
    }

    if (permission.stepUp && !isFresh(viewer)) {
      throw new SourceError("step_up_required", "Sign in again to do this.");
    }

    return true;
  }
}
