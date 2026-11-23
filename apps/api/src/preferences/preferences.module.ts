import { Global, Module } from "@nestjs/common";

import { PreferencesController } from "./preferences.controller";
import { PreferencesService } from "./preferences.service";
import { SafeModePolicy } from "./safe-mode";

@Global()
@Module({
  controllers: [PreferencesController],
  providers: [PreferencesService, SafeModePolicy],
  exports: [PreferencesService, SafeModePolicy],
})
export class PreferencesModule {}
