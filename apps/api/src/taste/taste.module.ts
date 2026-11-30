import { Module } from "@nestjs/common";

import { PostListModule } from "../post-list/post-list.module";
import { SourcesModule } from "../sources/sources.module";
import { TasteController } from "./taste.controller";
import { TasteService } from "./taste.service";

@Module({
  imports: [SourcesModule, PostListModule],
  controllers: [TasteController],
  providers: [TasteService],
})
export class TasteModule {}
