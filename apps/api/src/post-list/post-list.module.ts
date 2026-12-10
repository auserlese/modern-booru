import { Module } from "@nestjs/common";

import { FollowsModule } from "../follows/follows.module";
import { PersonalModule } from "../personal/personal.module";
import { SourcesModule } from "../sources/sources.module";
import { WritebackModule } from "../writeback/writeback.module";
import { PostListController } from "./post-list.controller";
import { PostCards } from "./post-cards.service";
import { PostListService } from "./post-list.service";
import { PostNeighborsService } from "./post-neighbors.service";

@Module({
  imports: [SourcesModule, WritebackModule, PersonalModule, FollowsModule],
  controllers: [PostListController],
  providers: [PostCards, PostListService, PostNeighborsService],
  exports: [PostCards],
})
export class PostListModule {}
