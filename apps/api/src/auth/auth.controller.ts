import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { type Auth, authLocation } from "./auth";
import { AUTH } from "./tokens";
import { Public } from "../authz/access";

/**
 * Better Auth's own routes (`/auth/*`: sign-up, sign-in, sign-out, verify-email, reset-password...). Better Auth
 * speaks Fetch, so the Fastify request is rebuilt as one under the public URL the browser sees, and the answer,
 * cookies and redirects included, is copied back. These routes are documented by Better Auth, not in our OpenAPI.
 */
@ApiExcludeController()
@Public()
@Controller("auth")
export class AuthController {
  private readonly location: ReturnType<typeof authLocation>;

  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(ENV) env: Pick<Env, "AUTH_PUBLIC_URL">
  ) {
    this.location = authLocation(env.AUTH_PUBLIC_URL);
  }

  @All("*")
  all(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    return this.handle(request, reply);
  }

  private async handle(request: FastifyRequest, reply: FastifyReply) {
    const { origin, prefix } = this.location;
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const response = await this.auth.handler(
      new Request(`${origin}${prefix}${request.url}`, {
        method: request.method,
        headers: fromNodeHeaders(request.headers),
        ...(hasBody && request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
      })
    );

    void reply.status(response.status);

    for (const [name, value] of response.headers) {
      if (name !== "set-cookie" && name !== "content-length") {
        void reply.header(name, value);
      }
    }

    const cookies = response.headers.getSetCookie();

    if (cookies.length > 0) {
      void reply.header("set-cookie", cookies);
    }

    return reply.send(response.body ? await response.text() : undefined);
  }
}
