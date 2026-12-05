import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Account } from "@unibooru/schemas";
import type { FastifyRequest } from "fastify";

/**
 * Who is asking. `account` is null for anonymous requests, which Safe mode treats as the strictest case.
 * `credentialSession` is the id from the ephemeral Credential cookie, which an anonymous visitor may hold too.
 * `signedInAt` is when the session was created by a sign-in, which step-up actions need to be recent.
 */
export type Viewer = { account: Account | null; credentialSession: string | null; signedInAt: Date | null };

export const ANONYMOUS: Viewer = { account: null, credentialSession: null, signedInAt: null };

export type ViewerRequest = FastifyRequest & { viewer?: Viewer };

export const viewerOf = (request: ViewerRequest): Viewer => request.viewer ?? ANONYMOUS;

export const CurrentViewer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Viewer =>
    viewerOf(context.switchToHttp().getRequest<ViewerRequest>())
);
