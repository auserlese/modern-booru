import { Module } from "@nestjs/common";

import { SourcesModule } from "../sources/sources.module";
import { TasteController } from "./taste.controller";
import { TasteService } from "./taste.service";

@Module({
  imports: [SourcesModule],
  controllers: [TasteController],
  providers: [TasteService],
})
export class TasteModule {}
