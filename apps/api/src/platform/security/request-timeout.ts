import {
  type CallHandler,
  type ExecutionContext,
  GatewayTimeoutException,
  Inject,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { type Observable, TimeoutError, catchError, throwError, timeout } from "rxjs";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";

const NO_TIMEOUT = "unibooru:no-request-timeout";

/** For routes that stream (video with Range, downloads): their length is the file's, not a stuck handler's. */
export const NoRequestTimeout = () => SetMetadata(NO_TIMEOUT, true);

/** Answers 504 when a handler has not finished within `REQUEST_TIMEOUT_MS`. The work behind it is not cancelled; its own timeouts (the Source call's 10 s) end it. */
@Injectable()
export class RequestTimeoutInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Pick<Env, "REQUEST_TIMEOUT_MS">
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const exempt = this.reflector.getAllAndOverride<boolean | undefined>(NO_TIMEOUT, [context.getHandler(), context.getClass()]);

    if (exempt || this.env.REQUEST_TIMEOUT_MS === 0) {
      return next.handle();
    }

    return next.handle().pipe(
      timeout(this.env.REQUEST_TIMEOUT_MS),
      catchError((error: unknown) =>
        throwError(() => (error instanceof TimeoutError ? new GatewayTimeoutException("The request took too long.") : error))
      )
    );
  }
}
