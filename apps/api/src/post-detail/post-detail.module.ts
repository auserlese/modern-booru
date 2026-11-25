import { Module } from "@nestjs/common";

import { PersonalModule } from "../personal/personal.module";
import { SourcesModule } from "../sources/sources.module";
import { WritebackModule } from "../writeback/writeback.module";
import { PostDetailController } from "./post-detail.controller";
import { PostDetailService } from "./post-detail.service";

@Module({
  imports: [SourcesModule, WritebackModule, PersonalModule],
  controllers: [PostDetailController],
  providers: [PostDetailService],
})
export class PostDetailModule {}
