import { Global, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

import { ShutdownState } from "../shutdown";
import { RequestTimeoutInterceptor } from "./request-timeout";

@Global()
@Module({
  providers: [ShutdownState, { provide: APP_INTERCEPTOR, useClass: RequestTimeoutInterceptor }],
  exports: [ShutdownState],
})
export class SecurityModule {}
