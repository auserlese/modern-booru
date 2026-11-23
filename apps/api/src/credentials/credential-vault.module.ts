import { Module } from "@nestjs/common";
import type { Redis } from "ioredis";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { REDIS } from "../redis/tokens";
import { SavedCredentials } from "./saved-credentials";
import { SecretBox } from "./secret-box";
import { CredentialVault } from "./credential-vault";
import { RedisCredentialStore } from "./credential-store";
import { CREDENTIAL_STORE, SECRET_BOX } from "./tokens";

/** Where the visitor's Credentials are kept and read back. Kept apart from the routes so `SourcesModule` can use it without a cycle. */
@Module({
  providers: [
    {
      provide: CREDENTIAL_STORE,
      inject: [REDIS],
      useFactory: (redis: Redis) => new RedisCredentialStore(redis),
    },
    { provide: SECRET_BOX, inject: [ENV], useFactory: (env: Env) => SecretBox.fromEnv(env) },
    SavedCredentials,
    CredentialVault,
  ],
  exports: [CredentialVault, SavedCredentials],
})
export class CredentialVaultModule {}
