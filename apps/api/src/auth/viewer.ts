import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Account } from "@unibooru/schemas";
import type { FastifyRequest } from "fastify";

/**
 * Who is asking. `account` is null for anonymous requests, which Safe mode treats as the strictest case.
 * `credentialSession` is the id from the ephemeral Credential cookie, which an anonymous visitor may hold too.
 */
export type Viewer = { account: Account | null; credentialSession: string | null };

export const ANONYMOUS: Viewer = { account: null, credentialSession: null };

export const REQUIRE_SESSION = "unibooru:require-session";

/** The route answers 401 `unauthorized` without a valid session. Without it a session is optional. */
export const RequireSession = () => SetMetadata(REQUIRE_SESSION, true);

export type ViewerRequest = FastifyRequest & { viewer?: Viewer };

export const viewerOf = (request: ViewerRequest): Viewer => request.viewer ?? ANONYMOUS;

export const CurrentViewer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Viewer =>
    viewerOf(context.switchToHttp().getRequest<ViewerRequest>())
);
