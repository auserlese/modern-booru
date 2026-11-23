import { Module } from "@nestjs/common";
import type { Redis } from "ioredis";

import { REDIS } from "../redis/tokens";
import { CredentialVault } from "./credential-vault";
import { RedisCredentialStore } from "./credential-store";
import { CREDENTIAL_STORE } from "./tokens";

/** Where the visitor's Credentials are kept and read back. Kept apart from the routes so `SourcesModule` can use it without a cycle. */
@Module({
  providers: [
    {
      provide: CREDENTIAL_STORE,
      inject: [REDIS],
      useFactory: (redis: Redis) => new RedisCredentialStore(redis),
    },
    CredentialVault,
  ],
  exports: [CredentialVault],
})
export class CredentialVaultModule {}
