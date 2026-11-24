import { Global, Module } from "@nestjs/common";
import type { DestinationStream } from "pino";
import type { Options } from "pino-http";
import { ClsModule, ClsService } from "nestjs-cls";
import { LoggerModule } from "nestjs-pino";

import type { Env } from "../../config/env";
import { ENV } from "../../config/tokens";
import { RequestContext } from "../request-context";
import { requestIdOf } from "../request-id";
import { httpOptions } from "./logger-options";

/** Where log lines go. Absent means stdout; a test supplies a stream it can read. */
export const LOG_STREAM = Symbol("LOG_STREAM");

@Global()
@Module({ providers: [{ provide: LOG_STREAM, useValue: undefined }], exports: [LOG_STREAM] })
class LogStreamModule {}

/**
 * pino as Nest's logger (`app.useLogger(app.get(Logger))`), one JSON line per request, and the request id in a CLS context
 * so code far from the controller (a queue producer) can still name the request it works for.
 */
@Global()
@Module({
  imports: [
    LogStreamModule,
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (request: Parameters<typeof requestIdOf>[0]) => requestIdOf(request),
      },
    }),
    LoggerModule.forRootAsync({
      inject: [ENV, ClsService, LOG_STREAM],
      useFactory: (env: Env, cls: ClsService, stream: DestinationStream | undefined) => {
        const context = new RequestContext(cls);
        const options = {
          ...httpOptions(env),
          // A job's lines name the request that enqueued it. (Lines inside a request already carry `reqId` from pino-http.)
          mixin: () => {
            const reqId = context.jobRequestId();

            return reqId === undefined ? {} : { reqId };
          },
        };

        const pinoHttp: Options | [Options, DestinationStream] = stream ? [options, stream] : options;

        return { pinoHttp };
      },
    }),
  ],
  providers: [RequestContext],
  exports: [RequestContext],
})
export class LoggingModule {}
