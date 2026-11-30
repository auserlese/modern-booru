import { Module } from "@nestjs/common";

import { HistoryModule } from "../history/history.module";
import { SourcesModule } from "../sources/sources.module";
import { WritebackModule } from "../writeback/writeback.module";
import { CredentialVaultModule } from "./credential-vault.module";
import { CredentialsController } from "./credentials.controller";
import { TrustedOriginGuard } from "./trusted-origin.guard";

@Module({
  imports: [CredentialVaultModule, SourcesModule, WritebackModule, HistoryModule],
  controllers: [CredentialsController],
  providers: [TrustedOriginGuard],
})
export class CredentialsModule {}
