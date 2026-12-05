import { Global, Module } from "@nestjs/common";

import type { Env } from "../config/env";
import { ENV } from "../config/tokens";
import { InstanceSettings } from "./instance-settings.service";
import { RedisSettingsBus } from "./settings-bus";
import { SETTINGS_BUS } from "./tokens";

@Global()
@Module({
  providers: [
    { provide: SETTINGS_BUS, inject: [ENV], useFactory: (env: Env) => new RedisSettingsBus(env.REDIS_URL) },
    InstanceSettings,
  ],
  exports: [InstanceSettings],
})
export class SettingsModule {}
