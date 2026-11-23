import { Global, Module } from "@nestjs/common";

import { BlacklistController } from "./blacklist.controller";
import { BlacklistService } from "./blacklist.service";

/** Global because the posts flow reads the Blacklist; it depends on nothing but the database and Preferences. */
@Global()
@Module({
  controllers: [BlacklistController],
  providers: [BlacklistService],
  exports: [BlacklistService],
})
export class BlacklistModule {}
