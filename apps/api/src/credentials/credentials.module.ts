import { Module } from "@nestjs/common";

import { SourcesModule } from "../sources/sources.module";
import { WritebackModule } from "../writeback/writeback.module";
import { CredentialVaultModule } from "./credential-vault.module";
import { CredentialsController } from "./credentials.controller";
import { TrustedOriginGuard } from "./trusted-origin.guard";

@Module({
  imports: [CredentialVaultModule, SourcesModule, WritebackModule],
  controllers: [CredentialsController],
  providers: [TrustedOriginGuard],
})
export class CredentialsModule {}
